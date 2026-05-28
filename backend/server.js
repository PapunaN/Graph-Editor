import express from 'express';
import cors from 'cors';
import { readFile, writeFile, mkdir } from 'fs/promises';
import { existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, 'data');
const GRAPH_FILE = join(DATA_DIR, 'graph.json');

const DEFAULT_GRAPH = {
  meta: { version: 1, updatedAt: new Date().toISOString() },
  nodes: [
    { id: 'n1', type: 'component', position: { x: 100, y: 150 }, data: { label: 'Server A' } },
    { id: 'n2', type: 'component', position: { x: 350, y: 150 }, data: { label: 'Server B' } }
  ],
  edges: [
    { id: 'e1', source: 'n1', target: 'n2', label: 'depends_on' }
  ]
};

async function readGraph() {
  if (!existsSync(GRAPH_FILE)) {
    await mkdir(DATA_DIR, { recursive: true });
    await writeFile(GRAPH_FILE, JSON.stringify(DEFAULT_GRAPH, null, 2));
    return DEFAULT_GRAPH;
  }
  const raw = await readFile(GRAPH_FILE, 'utf-8');
  return JSON.parse(raw);
}

function validateGraph(graph) {
  const errors = [];

  if (!graph.nodes || !Array.isArray(graph.nodes)) return ['nodes must be an array'];
  if (!graph.edges || !Array.isArray(graph.edges)) return ['edges must be an array'];

  // Unique node ids
  const nodeIds = new Set();
  for (const n of graph.nodes) {
    if (nodeIds.has(n.id)) errors.push(`Duplicate node id: ${n.id}`);
    nodeIds.add(n.id);
    if (typeof n.position?.x !== 'number' || typeof n.position?.y !== 'number') {
      errors.push(`Node ${n.id} has non-numeric position`);
    }
  }

  // Unique edge ids + valid source/target
  const edgeIds = new Set();
  for (const e of graph.edges) {
    if (edgeIds.has(e.id)) errors.push(`Duplicate edge id: ${e.id}`);
    edgeIds.add(e.id);
    if (!nodeIds.has(e.source)) errors.push(`Edge ${e.id} source '${e.source}' not found`);
    if (!nodeIds.has(e.target)) errors.push(`Edge ${e.id} target '${e.target}' not found`);
  }

  return errors;
}

async function writeGraphAfterValidation(graph) {
  const errors = validateGraph(graph);
  if (errors.length > 0) {
    return { errors };
  }
  graph.meta = {
    version: graph.meta?.version ?? 1,
    updatedAt: new Date().toISOString()
  };
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(GRAPH_FILE, JSON.stringify(graph, null, 2));
  return { ok: true, updatedAt: graph.meta.updatedAt };
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.get('/api/graph', async (req, res) => {
  try {
    const graph = await readGraph();
    res.json(graph);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/export', async (req, res) => {
  try {
    const graph = await readGraph();
    const body = JSON.stringify(graph, null, 2);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="graph.json"');
    res.send(body);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/graph', async (req, res) => {
  try {
    const result = await writeGraphAfterValidation(req.body);
    if (result.errors) {
      return res.status(400).json({ errors: result.errors });
    }
    res.json({ ok: true, updatedAt: result.updatedAt });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/import', async (req, res) => {
  try {
    const graph = req.body;
    if (graph === null || typeof graph !== 'object' || Array.isArray(graph)) {
      return res.status(400).json({
        error: 'Request body must be a JSON object with nodes and edges'
      });
    }
    const result = await writeGraphAfterValidation(graph);
    if (result.errors) {
      return res.status(400).json({ errors: result.errors });
    }
    res.json({ ok: true, updatedAt: result.updatedAt, graph });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`Graph API running on http://localhost:${PORT}`));
