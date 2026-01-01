require("dotenv").config();

// SeedHub main server file (index.js)
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

// Configuration
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.API_KEY || null;  // optional API key for deletion

// Initialize Express app and HTTP server
const app = express();
const server = http.createServer(app);

// Attach Socket.IO to the HTTP server
const io = new Server(server);
// (You can enable CORS in Socket.IO if needed, e.g., Server(server, { cors: { origin: "*" } }))

// Middleware to parse JSON request bodies
app.use(express.json());

// Ensure the seeds directory exists
const seedsDir = path.join(__dirname, 'seeds');
fs.mkdirSync(seedsDir, { recursive: true });  // creates folder if not exists

// Helper function to get file path for a given seed ID
function getSeedFilePath(id) {
  return path.join(seedsDir, `${id}.json`);
}

// POST /seed - Create a new seed
app.post('/seed', async (req, res) => {
  try {
    const { name, data } = req.body;
    if (!name || data === undefined) {
      return res.status(400).json({ error: 'Missing "name" or "data" in request body' });
    }
    // Create seed object with unique ID and timestamp
    const seed = {
      id: randomUUID(),
      name: name,
      data: data,
      createdAt: new Date().toISOString()
    };
    // Save seed to a file as JSON
    await fs.promises.writeFile(getSeedFilePath(seed.id), JSON.stringify(seed, null, 2));
    // Emit a WebSocket event to notify clients of the new seed
    io.emit('new-seed', seed);
    // Respond with the created seed
    return res.status(201).json(seed);
  } catch (err) {
    console.error('Error saving seed:', err);
    return res.status(500).json({ error: 'Could not save seed' });
  }
});

// GET /seeds - List all seeds
app.get('/seeds', async (req, res) => {
  try {
    const files = await fs.promises.readdir(seedsDir);
    const seeds = await Promise.all(
      files
        .filter(filename => filename.endsWith('.json'))
        .map(async filename => {
          const content = await fs.promises.readFile(path.join(seedsDir, filename), 'utf8');
          return JSON.parse(content);
        })
    );
    return res.status(200).json(seeds);
  } catch (err) {
    console.error('Error listing seeds:', err);
    return res.status(500).json({ error: 'Could not list seeds' });
  }
});

// GET /seed/:id - Get a single seed by ID
app.get('/seed/:id', async (req, res) => {
  const seedId = req.params.id;
  const filePath = getSeedFilePath(seedId);
  try {
    const content = await fs.promises.readFile(filePath, 'utf8');
    const seed = JSON.parse(content);
    return res.status(200).json(seed);
  } catch (err) {
    if (err.code === 'ENOENT') {
      // File not found -> seed does not exist
      return res.status(404).json({ error: 'Seed not found' });
    }
    console.error('Error reading seed:', err);
    return res.status(500).json({ error: 'Could not fetch seed' });
  }
});

// DELETE /seed/:id - Delete a seed by ID (requires API key if set)
app.delete('/seed/:id', async (req, res) => {
  const seedId = req.params.id;
  // If an API key is set in the environment, require it for this request
  if (API_KEY) {
    const clientKey = req.get('X-API-Key') || req.query.apiKey;
    if (!clientKey || clientKey !== API_KEY) {
      return res.status(403).json({ error: 'Forbidden: invalid API key' });
    }
  }
  try {
    await fs.promises.unlink(getSeedFilePath(seedId));
    // Emit a WebSocket event to notify clients of the deletion
    io.emit('deleted-seed', seedId);
    return res.status(200).json({ success: true });
  } catch (err) {
    if (err.code === 'ENOENT') {
      return res.status(404).json({ error: 'Seed not found' });
    }
    console.error('Error deleting seed:', err);
    return res.status(500).json({ error: 'Could not delete seed' });
  }
});

// Basic home page just to test browser + socket.io
app.get('/', (req, res) => {
  res.send(`
    <html>
      <body>
        <h1>SeedHub is running ✅</h1>
        <p>Open DevTools (F12 → Console) and paste the Socket.IO test snippet.</p>
      </body>
    </html>
  `);
});

// Health check
app.get("/health", (req, res) => res.json({ ok: true }));

// Start the server
server.listen(PORT, () => {
  console.log(`✅ SeedHub server is listening on port ${PORT}`);
});