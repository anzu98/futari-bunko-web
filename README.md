# ふたり文庫

ふたりだけで使う共有の本棚。読んだ本、記事、動画、音声、曲、PDFを背表紙として棚に並べる。

## できること

- 棚に入れる（URL、種類、日付、メモ、ファイル）
- それぞれの「読んだ・見た・聴いた」日を記録する
- 相手にすすめる（背表紙の上にしおりが出る）
- 貸し借りを記録する（貸出中は背表紙が点線になる）
- ふたりとも読んだ数で、文庫の鳥が進化する（たまご → ひな → わか鳥 → 文鳥 → はかせ文鳥）

## ファイルの役割

| ファイル | 中身 |
|---|---|
| `index.html` | 画面のすべて（見た目と動き） |
| `backend.js` | 保存先（Supabase）につなぐ部分。ログイン、棚の中身、ファイル |
| `config.js` | 保存先の行き先。Supabaseの2つの値を入れる |
| `supabase/schema.sql` | Supabase側の準備。表、名簿、読み書きの決まり |
| `vendor/` | Supabaseにつなぐための部品（supabase-js 2.121.0）。版を固定して同梱している |

## 動かすまで

1. Supabaseでプロジェクトを作る
2. `supabase/schema.sql` の中身をSQL Editorに貼り、貼った先で名簿（いちばん下）をふたりのメールアドレスに書き換えて実行する
3. `config.js` に Project URL と Publishable key を入れる
4. GitHub Pagesで公開する（Settings → Pages → main ブランチ）
5. Supabaseのログイン設定に、公開したURLを登録する

## ログインの仕組み

メールアドレスを入れると、ログイン用のリンクが届く。パスワードはない。
名簿（`members` の表）に入っているメールアドレスだけが、棚を読み書きできる。

## 直し方

Claudeにこのリポジトリをつないで、やりたいことを言葉で頼む。
見た目は `index.html`、保存まわりは `backend.js`、権限は `supabase/schema.sql`。

## 注意

- このリポジトリは公開されている。メールアドレスなど個人の情報は、どのファイルにも書かない。
- `config.js` に入れてよいのは Publishable key（または anon public key）だけ。`secret` や `service_role` の鍵は入れない。
- 無料枠のSupabaseは、しばらく使わないと止まる。止まっていたらSupabaseの画面から起こす。
