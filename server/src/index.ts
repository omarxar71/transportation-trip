import app from './app.js';

// Long-running server for local development and Render. Vercel uses api/index.ts instead.
const port = Number(process.env.PORT || 3000);
app.listen(port, '0.0.0.0', () => console.log(`Rahma trips API listening on :${port}`));
