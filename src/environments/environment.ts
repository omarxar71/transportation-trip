declare global {
  interface Window { rahmaConfig?: { apiUrl?: string } }
}

export const environment = {
  apiUrl: window.rahmaConfig?.apiUrl || 'http://localhost:3000/api'
};
