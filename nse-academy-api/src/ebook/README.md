# Ebooks and add-ons

Books are sold from our own catalogue (`EbookProduct`), managed in the CMS under **Market & content → Ebooks & add-ons**.

## An add-on is a book with a course

Buying it opens the ebook and the course in one payment.

1. In the CMS Content Manager, create the course with **is_addon** ticked, then its modules and lessons.
   - `body_markdown` is the **public preview** of a lesson.
   - `members_body` is the **paid text**. It is private: only the API can read it, after checking the buyer.
   - Leave `members_body` empty and the preview is all there is.
2. Add the book, choose the course, set the price, and save.
3. Upload the PDF or EPUB (30 MB at most), then tick **On sale**.

Apps older than this feature do not list add-on courses (`/api/courses` hides them unless `addons=include`).

## Rules

- The price always comes from the catalogue. A payment that is short of it unlocks nothing and the admin is told.
- Subscriptions include only the books ticked for that plan.
- Files are stored in Postgres (`EbookFile`), so the database backup covers them.
- Until a book's file is stored here, it is still delivered from Dexter. **Copy file from Dexter** moves it across.
