// ふたり文庫：保存先（Supabase）につなぐ部分。
// 画面（index.html）は window.Backend だけを使う。保存先を変えるときは、このファイルだけ直す。
(function () {
  'use strict';

  var cfg = window.FUTARI_CONFIG || {};
  var configured = !!(cfg.supabaseUrl && cfg.supabaseKey && window.supabase && window.supabase.createClient);
  var sb = configured ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey) : null;

  var session = null;      // ログイン中の人
  var names = {};          // user_id → 表示名（members の表から）
  var rows = [];           // 棚の中身の控え
  var listeners = [];      // 画面側の「変わったら教えて」
  var loading = null;

  function fail(error, fallback) {
    return { shown: fallback + (error && error.message ? '（' + error.message + '）' : '') };
  }
  function myEmail() {
    return session && session.user && session.user.email ? String(session.user.email).toLowerCase() : '';
  }

  // ---- はじめに1回：ログインしているか、名簿に入っているかを確かめる ----
  function init() {
    return sb.auth.getSession().then(function (r) {
      session = r && r.data ? r.data.session : null;
      if (!session) return { state: 'signedout' };
      return sb.from('members').select('email,user_id,name').then(function (res) {
        if (res.error) return { state: 'error', email: myEmail(), message: res.error.message };
        var list = res.data || [], mine = null;
        list.forEach(function (m) {
          if (m.user_id) names[m.user_id] = m.name || '';
          if (String(m.email).toLowerCase() === myEmail()) mine = m;
        });
        if (!mine) return { state: 'notmember', email: myEmail() };
        names[session.user.id] = mine.name || '';
        if (mine.user_id === session.user.id) return { state: 'ok', email: myEmail() };
        // 初めてのログイン：名簿の自分の行に、自分のIDを書き込む
        return sb.from('members').update({ user_id: session.user.id }).eq('email', mine.email).then(function () {
          return { state: 'ok', email: myEmail() };
        });
      });
    });
  }
  function signIn(email) {
    return sb.auth.signInWithOtp({
      email: email,
      options: { emailRedirectTo: location.origin + location.pathname }
    }).then(function (r) { if (r.error) throw fail(r.error, 'メールを送れなかった'); });
  }
  function signOut() {
    return sb.auth.signOut().then(function () { location.reload(); });
  }

  // ---- 棚の中身 ----
  function emit() {
    var snap = {
      docs: rows.map(function (r) { return { id: r.id, exists: true, data: function () { return r.data || {}; } }; }),
      metadata: { fromCache: false }
    };
    listeners.slice().forEach(function (f) { try { f.next(snap); } catch (e) { console.error(e); } });
  }
  function reload() {
    if (loading) return loading;
    loading = sb.from('items').select('id,data').then(function (res) {
      loading = null;
      if (res.error) throw res.error;
      rows = res.data || [];
      emit();
    }, function (e) { loading = null; throw e; });
    return loading;
  }
  function merge(base, patch) {
    var out = {}, k;
    for (k in base) out[k] = base[k];
    for (k in patch) {
      var a = out[k], b = patch[k];
      var plain = function (x) { return x && typeof x === 'object' && !Array.isArray(x); };
      out[k] = plain(a) && plain(b) ? merge(a, b) : b;
    }
    return out;
  }
  var watching = false;
  function watch() {
    if (watching) return;
    watching = true;
    // 相手が入れたものをすぐ映す。つながらなくても、画面に戻ったときに読み直す。
    try {
      sb.channel('items-all')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, function () { reload().catch(function () {}); })
        .subscribe();
    } catch (e) { console.warn(e); }
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) reload().catch(function () {});
    });
  }
  var db = {
    collection: function () {
      return {
        onSnapshot: function (next, error) {
          var l = { next: next };
          listeners.push(l);
          reload().catch(function (e) { if (error) error(e); });
          watch();
          return function () { listeners = listeners.filter(function (x) { return x !== l; }); };
        },
        add: function (data) {
          return sb.from('items').insert({ data: data }).then(function (res) {
            if (res.error) throw fail(res.error, '保存できなかった');
            return reload();
          });
        }
      };
    },
    doc: function (path) {
      var id = String(path).split('/')[1];
      return {
        update: function (patch) {
          return sb.from('items').select('id,data').eq('id', id).maybeSingle().then(function (res) {
            if (res.error || !res.data) throw fail(res.error, '保存できなかった。もう棚にないかもしれない');
            return sb.from('items').update({ data: merge(res.data.data || {}, patch), updated_at: new Date().toISOString() }).eq('id', id);
          }).then(function (res) {
            if (res.error) throw fail(res.error, '保存できなかった');
            return reload();
          });
        },
        delete: function () {
          return sb.from('items').delete().eq('id', id).then(function (res) {
            if (res.error) throw fail(res.error, '棚から出せなかった');
            return reload();
          });
        }
      };
    }
  };

  // ---- だれが見ているか ----
  var user = {
    id: function () { return Promise.resolve(session ? session.user.id : null); },
    can: function () { return Promise.resolve(!!session); },
    profiles: function (ids) {
      var out = {};
      (ids || []).forEach(function (id) { out[id] = { name: names[id] || '' }; });
      return Promise.resolve(out);
    }
  };

  // ---- ファイル（PDFなど）----
  var assets = {
    upload: function (file) {
      var ext = (String(file.name || '').match(/\.([A-Za-z0-9]{1,8})$/) || [])[1] || 'bin';
      var id = Date.now() + '-' + Math.random().toString(36).slice(2, 10) + '.' + ext.toLowerCase();
      return sb.storage.from('files').upload(id, file, { contentType: file.type || 'application/octet-stream' }).then(function (res) {
        if (res.error) throw { message: 'ファイルを上げられなかった（' + res.error.message + '）' };
        return { id: id };
      });
    },
    delete: function (id) {
      return sb.storage.from('files').remove([id]);
    }
  };
  function fileUrl(id) {
    // 1時間だけ開けるリンクを作る
    return sb.storage.from('files').createSignedUrl(id, 3600).then(function (res) {
      return res && res.data ? res.data.signedUrl : null;
    });
  }

  window.Backend = {
    configured: configured,
    init: init, signIn: signIn, signOut: signOut,
    db: db, user: user, assets: assets, fileUrl: fileUrl
  };
})();
