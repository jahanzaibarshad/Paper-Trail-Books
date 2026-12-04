export function sampleBooks() {
  return [
    ['Pride and Prejudice', 'Jane Austen', '9780141439518', 'Fiction', 129900, 28],
    ['The Great Gatsby', 'F. Scott Fitzgerald', '9780743273565', 'Fiction', 149900, 18],
    ['To Kill a Mockingbird', 'Harper Lee', '9780061120084', 'Fiction', 169900, 22],
    ['Nineteen Eighty-Four', 'George Orwell', '9780451524935', 'Classics', 119900, 4],
    ['The Hobbit', 'J. R. R. Tolkien', '9780547928227', 'Fantasy', 219900, 35],
    ['The Catcher in the Rye', 'J. D. Salinger', '9780316769488', 'Classics', 139900, 3],
    ['Brave New World', 'Aldous Huxley', '9780060850524', 'Classics', 159900, 0],
    ['The Odyssey', 'Homer', '9780140268867', 'Classics', 189900, 16],
    ['Crime and Punishment', 'Fyodor Dostoevsky', '9780140449136', 'Classics', 229900, 24],
    ['The Alchemist', 'Paulo Coelho', '9780062315007', 'Fiction', 179900, 40],
    ['Atomic Habits', 'James Clear', '9780735211292', 'Personal growth', 249900, 48],
    ['Deep Work', 'Cal Newport', '9781455586691', 'Personal growth', 229900, 26],
  ].map(([title, author, isbn, category, priceCents, stock]) => ({
    title,
    author,
    isbn,
    category,
    priceCents,
    stock,
  }));
}
