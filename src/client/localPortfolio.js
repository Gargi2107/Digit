import { emptyPortfolio } from '../domain/ledger.js';

let connection;
function database() {
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open('digit-paper-trading', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('portfolios');
      request.onsuccess = () => {
        request.result.onversionchange = () => {
          request.result.close();
          connection = undefined;
        };
        resolve(request.result);
      };
      request.onerror = () => reject(new Error('Portfolio storage is unavailable in this browser.'));
    }).catch(error => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

export async function readPortfolio(key) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const request = db.transaction('portfolios').objectStore('portfolios').get(key);
    request.onsuccess = () => resolve(request.result ?? emptyPortfolio());
    request.onerror = () => reject(new Error('Your portfolio could not be loaded.'));
  });
}
