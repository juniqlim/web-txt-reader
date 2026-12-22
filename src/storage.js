// 마지막으로 연 책을 브라우저 안(IndexedDB)에만 보관한다. 책은 localStorage에 담기엔 크다.
const run = async (mode, action) => {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('web-txt-reader', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('books');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('books', mode);
      const request = action(transaction.objectStore('books'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
};

export const saveLastBook = (book) => run('readwrite', (books) => books.put(book, 'last'));
export const loadLastBook = () => run('readonly', (books) => books.get('last'));

// 읽던 위치는 앱이 갑자기 닫혀도 남도록 곧바로 저장되는 localStorage에 둔다.
const positionKey = ({ name, bytes }) => `position:${bytes.length}:${name}`;
// at은 읽은 시각이다. 다른 기기에서 읽은 자리와 어느 쪽이 나중인지 견준다.
export const savePosition = (book, { paragraph, index }) =>
  localStorage.setItem(positionKey(book), JSON.stringify({ paragraph, index, at: Date.now() }));
export const loadPosition = (book) => JSON.parse(localStorage.getItem(positionKey(book)));
