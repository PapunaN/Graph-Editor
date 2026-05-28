# Graph Editor — POC

Single-user visual graph editor backed by a JSON file. Built with React Flow, Zustand, Dagre, and Express. **Filtering** (node type + label) is view-only and does not change persisted data until you edit the graph (edits are **auto-saved** to the server after a short idle delay). **Export** always uses the native `graph.json` shape. **Import** accepts that same shape, or a **Neo4j-style JSON export** (`nodes` + `relationships`). Native POC files go straight to `POST /api/import`. Neo4j files open an **import wizard** first: you map each unique Neo4j **label** to a POC node type (`component` / `entity` / `event`) with regex-based defaults ([`guessNodeType.ts`](frontend/src/importers/guessNodeType.ts)), then confirm; only then does the client convert to the internal document and call `POST /api/import` (no Neo4j driver or live database). Validation rules on the server are unchanged. On success the API returns the persisted document in the response body; the client updates React Flow state from that payload (no extra `GET /api/graph`). The full-screen **Loading graph…** overlay covers native imports and the Neo4j path **after** you confirm the wizard (not while the modal is open).

---

## How to run

### 1. Backend

```bash
cd backend
npm install
npm run dev     # starts on http://localhost:3001
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev     # starts on http://localhost:5173
```

Open **http://localhost:5173** in your browser.

The Vite dev server proxies `/api/*` to `http://localhost:3001`, so no CORS issues.

---

## Project structure

```
graph-editor/
├── backend/
│   ├── server.js          # Express API (graph, import, export)
│   ├── package.json
│   └── data/
│       └── graph.json     # Persisted graph (auto-created on first run)
└── frontend/
    ├── src/
    │   ├── App.tsx
    │   ├── types.ts
    │   ├── api/graphApi.ts          # fetch, PUT persist, import, export download
    │   ├── store/graphStore.ts      # Zustand store (+ undo/redo stacks)
    │   ├── store/history.ts         # Command factories (do/undo)
    │   ├── utils/dagreLayout.ts     # Dagre layout helper
    │   ├── utils/graphFilter.ts     # View-layer filter helpers (visible node ids)
    │   ├── utils/edgeCategory.ts    # Edge label → semantic category + stroke styles (view only)
    │   ├── importers/               # Neo4j-style JSON → GraphDocument (see README)
    │   │   ├── externalJsonToGraphDocument.ts  # + parsedRootIsNeo4jExport (wizard gate)
    │   │   ├── neo4jToGraphDocument.ts         # optional labelMapping for wizard
    │   │   ├── neo4jLabelStats.ts              # unique labels + counts + heuristic map
    │   │   ├── guessNodeType.ts                # wizard pre-fill heuristics
    │   │   ├── neo4jTypes.ts
    │   │   ├── fixtures/neo4j-sample.json
    │   │   └── smoke-cli.ts       # dev-only; excluded from tsc (run with tsx)
    │   └── components/
    │       ├── GraphCanvas.tsx      # React Flow canvas: filters, selection/neighbour dimming, edge styles, impact trace UI
    │       ├── ColoredGraphNode.tsx # Custom node per semantic type (colors; white label text)
    │       ├── Toolbar.tsx          # Top bar
    │       ├── FilterBar.tsx        # Type + label filters (view only)
    │       ├── ImportWizard.tsx     # Neo4j label → POC type modal (overlay)
    │       ├── InspectorPanel.tsx   # Right-side inspector
    │       └── Toast.tsx            # Save/error toast
    ├── vite.config.ts
    └── tsconfig.json
```

---

## API

| Method | Path         | Description |
| ------ | ------------ | ----------- |
| GET    | /api/graph   | Returns the stored graph JSON document |
| PUT    | /api/graph   | Validates and overwrites `graph.json` |
| POST   | /api/import  | Same body as PUT: validates and replaces the stored graph (overwrite). **200** body: `{ ok: true, updatedAt, graph }` where `graph` is the saved document (including `meta`) |
| GET    | /api/export  | Downloads the current graph as `graph.json` (`Content-Disposition: attachment`, pretty-printed body) |

### Validation (PUT and POST /api/import)

Shared `validateGraph` logic on the server:

- `nodes` and `edges` must be arrays
- Node IDs must be unique
- Edge IDs must be unique
- Edge `source` and `target` must reference existing node IDs
- Node `position.x` and `position.y` must be numbers

**POST /api/import** returns **400** with `{ error: "..." }` if the body is missing or not a JSON object; validation failures return **400** with `{ errors: string[] }` (same shape as a failed PUT). On **200**, the client expects `graph` in the response; older servers without that field will surface a clear client error—restart the backend after updating.

### UI: Import / Export

In the toolbar: **↑ Import** opens a file picker (`.json`). The client parses JSON:

- **Native POC graph:** root object with `nodes` and `edges`, every node has numeric `position.x` / `position.y`. Routed through [`externalJsonToGraphDocument`](frontend/src/importers/externalJsonToGraphDocument.ts) and sent to `POST /api/import` (after optional `meta` normalization). **No wizard.**
- **Neo4j-style export:** detected with [`parsedRootIsNeo4jExport`](frontend/src/importers/externalJsonToGraphDocument.ts) (same rules as the Neo4j conversion branch). The app sets `pendingImport` in the store and shows [`ImportWizard`](frontend/src/components/ImportWizard.tsx): one row per unique Neo4j label (with node counts), dropdowns for `component` / `entity` / `event`, and color dots matching the canvas palette. **Cancel** discards the file; **Import** runs [`neo4jExportToGraphDocument`](frontend/src/importers/neo4jToGraphDocument.ts) with your `labelMapping`, then `POST /api/import`. While the wizard is open, `isLoading` is false so the canvas is not blocked. After you confirm, the **Loading graph…** overlay runs for the network round-trip. Use **⊞ Auto Layout** after import if you want a Dagre arrangement.

If conversion or validation fails, the UI shows an error toast (API returns `errors: string[]` for invalid graphs). On success, a toast confirms the save and includes the server `updatedAt` timestamp.

**↓ Export** downloads whatever is currently stored on the server via `GET /api/export`. After edits finish syncing (`✓ Synced` in the toolbar), that matches the canvas; if you export while the status shows **Pending sync** or **Saving…**, wait until sync completes to capture the latest changes.

---

## Neo4j-style import JSON (file only)

Use this when you export from Neo4j externally (e.g. Cypher / scripts) without connecting the POC to a database.

### Import wizard (UI)

For Neo4j-shaped files, the **import wizard** appears before any `POST /api/import`. It lists every **unique** string in the nodes’ `labels` arrays (with counts; a multi-label node increments each of its labels). Default POC types are filled by [`guessNodeType`](frontend/src/importers/guessNodeType.ts); you can override per label. The mapper applies **`labelMapping[labels[0]]`** when building each node (primary Neo4j label only). Programmatic / dev paths that call [`externalJsonToGraphDocument`](frontend/src/importers/externalJsonToGraphDocument.ts) **without** going through the wizard omit `labelMapping` and keep the older name-based fallback in [`neo4jToGraphDocument.ts`](frontend/src/importers/neo4jToGraphDocument.ts) (e.g. [`smoke-cli.ts`](frontend/src/importers/smoke-cli.ts)).

Relationship rows where **all** endpoints are missing (`null`, or blank strings from a table export) are **skipped** so a leading empty grid row does not fail the import.

**Nodes** (each object should allow identifying the node; optional fields are used for labels and typing):

| Field | Role |
| ----- | ---- |
| `elementId` | Neo4j 5 string id (preferred for stable mapping) |
| `id` / `identity` | Fallback identifiers (`neo4j-node-…` prefix when numeric) |
| `labels` | In the **wizard UI**, the first label selects the row’s mapped POC `type`. Without a mapping (e.g. smoke-cli), literals `component` / `entity` / `event` (and legacy `default` → `component`) still map directly; other names fall back to `component`. |
| `properties` | Shallow-copied into POC `data.properties` (full key/value map). The display string `data.label` is still derived from these fields (`name`, then `title`, then first non-empty string value, else node id). |

**Relationships:**

| Field | Role |
| ----- | ---- |
| `type` | POC edge `label` (fallback: relation properties or `related_to`) |
| `startNodeElementId` / `endNodeElementId` | Endpoints (Neo4j 5) |
| `start` / `end` | Legacy: values matching node `identity` |

**Example** (see also [`frontend/src/importers/fixtures/neo4j-sample.json`](frontend/src/importers/fixtures/neo4j-sample.json)):

```json
{
  "format": "neo4j",
  "nodes": [
    { "elementId": "4:xx:0", "labels": ["Server"], "properties": { "name": "Server A" } },
    { "elementId": "4:xx:1", "labels": ["Server"], "properties": { "name": "Server B" } }
  ],
  "relationships": [
    {
      "elementId": "5:yy:0",
      "type": "DEPENDS_ON",
      "startNodeElementId": "4:xx:0",
      "endNodeElementId": "4:xx:1"
    }
  ]
}
```

**Dev check** (optional): from `frontend/`, run `npx tsx src/importers/smoke-cli.ts` to convert the fixture and mirror server-side `validateGraph` checks.

---

## graph.json format

```json
{
  "meta": { "version": 1, "updatedAt": "2024-01-01T00:00:00.000Z" },
  "nodes": [
    {
      "id": "n1",
      "type": "component",
      "position": { "x": 100, "y": 150 },
      "data": { "label": "Server A" }
    },
    {
      "id": "n2",
      "type": "entity",
      "position": { "x": 350, "y": 150 },
      "data": {
        "label": "Database",
        "properties": {
          "engine": "PostgreSQL",
          "region": "eu-west-1"
        }
      }
    }
  ],
  "edges": [
    {
      "id": "e1",
      "source": "n1",
      "target": "n2",
      "label": "depends_on"
    }
  ]
}
```

**Node types:** `component` | `entity` | `event` (legacy `default` in JSON is normalized to `component` on import/load — avoid `default` because XY Flow styles `.react-flow__node-default`.)  
**Node `data`:** `label` (string, shown on the canvas) and optional `properties` (`Record` of JSON-compatible values), e.g. from Neo4j import. Load/save keeps the whole `data` object. In the Inspector, **Properties** is edited as key/value rows: add or remove rows, use **Apply properties** to commit (values may be JSON for numbers, booleans, objects, arrays). Each apply is one undo step (`update_node_properties` in [`history.ts`](frontend/src/store/history.ts)).  
**Inspector labels (node + edge):** the **Label** text fields use a **local draft** and commit to the store only after **~400 ms idle** or on **blur** (leaving the field), so each typed word is not a separate undo step and does not spam autosave. Undo/redo still syncs the draft when the stored label changes. Implementation: [`useDebouncedInspectorLabel`](frontend/src/components/InspectorPanel.tsx).  
**Editable fields:** node `data.label`, node `data.properties` (via Inspector), node `type`, edge `label`

**Canvas styling (not stored in JSON):** nodes render with a type-based fill in the editor — `component` blue (`#4A90D9`), `entity` purple (`#7B68EE`), `event` orange (`#E07B54`), white label text. Edge relationship labels are **hidden by default** and only shown when that edge is selected or either endpoint node is selected (reduces clutter; labels remain in the model and in the Inspector).

**Directed edges:** every edge uses a closed arrow at the **target** end (`MarkerType.ArrowClosed`), via `defaultEdgeOptions` on `<ReactFlow>` and per-edge `markerEnd` in derived edges so the arrow **color matches the edge stroke**.

**Selection neighbourhood:** when a **node** is selected, that node, its immediate neighbours (any visible edge incident on it), and those incident edges stay at full opacity; all other visible nodes and edges use opacity **0.15**. Clicking the **pane** clears selection and restores full visibility. (Selecting only an edge does not trigger this dimming.)

**Edge style by `label` (derived in [`edgeCategory.ts`](frontend/src/utils/edgeCategory.ts), exact string after trim):**

| Category | Example labels | Stroke |
| -------- | -------------- | ------ |
| Infrastructure / dependency | `routes_to`, `forwards_to`, `authenticates_via`, `reads_from`, `reads_writes`, `caches_in`, `publishes_to`, `triggers`, `sends_via`, `calls`, `resolves_to` | Solid `#888`, width 1.5 |
| Monitoring / observability | `monitors`, `aggregates_logs`, `backs_up` | Dashed `6 3`, `#666`, width 1 |
| Event / incident | `triggered`, `detected`, `caused`, `affected`, `correlates_with`, `investigating`, `executed`, `response_to`, `resolved_by`, `performed_on` | Solid `#E07B54` (event-node orange), width 1.5 |

Any other label (e.g. `relates_to`, `depends_on`) is treated as **infrastructure** for styling.

**Impact trace (downstream):** right-click a node → **Trace downstream impact**. A breadth-first walk follows **outgoing** edges only, restricted to nodes/edges that are **visible under the current filters** (`getVisibleNodeIds`). Reachable nodes get a red outline (`#E05454`); everything else on the canvas is dimmed to **0.1** opacity. A top banner shows the count and source label; **Clear** exits the mode. This state lives in **local React state inside `GraphCanvas` only** — not in Zustand, not in undo/redo, and not in `graph.json`.

---

## POC implementatie

### Undo en redo

De graph editor gebruikt een **action-based command history** (geen volledige deep-clone snapshot per actie):

| Onderdeel | Locatie / gedrag |
| --------- | ---------------- |
| Command-definities (`do` / `undo`) | [`frontend/src/store/history.ts`](frontend/src/store/history.ts) |
| Geschiedenis in Zustand | [`frontend/src/store/graphStore.ts`](frontend/src/store/graphStore.ts): `historyPast`, `historyFuture`, `historyLimit`, `undo`, `redo` |
| Verplaatsen (batching) | [`frontend/src/components/GraphCanvas.tsx`](frontend/src/components/GraphCanvas.tsx): `onNodeDragStart` / `onNodeDragStop` — één history-item per voltooide sleep |
| Toolbar + sneltoetsen | [`frontend/src/components/Toolbar.tsx`](frontend/src/components/Toolbar.tsx): knoppen **↶ Undo** / **↷ Redo**; [`frontend/src/App.tsx`](frontend/src/App.tsx): **Ctrl/Cmd+Z** (undo), **Ctrl/Cmd+Y** en **Ctrl/Cmd+Shift+Z** (redo) |

**Ondersteunde acties:** node toevoegen/verwijderen, edge toevoegen/verwijderen, node verplaatsen, node- en edgelabel wijzigen, **node properties** toepassen (Inspector). **Verwijderen van een node** is een **samengestelde actie**: undo herstelt de node én alle incidente edges in één stap (consistent met gekoppelde deletes).

**Persistentie:** de undo-stack wordt **niet** in `graph.json` opgeslagen. Na **laden** van de graph (`loadGraph`) worden `historyPast` en `historyFuture` gereset.

### JSON import en export

| Onderdeel | Locatie / gedrag |
| --------- | ---------------- |
| Endpoints | [`backend/server.js`](backend/server.js): `writeGraphAfterValidation` deelt validatie tussen `PUT /api/graph` en `POST /api/import`; `GET /api/export` leest `graph.json` en stuurt een download |
| Extern → intern | [`externalJsonToGraphDocument.ts`](frontend/src/importers/externalJsonToGraphDocument.ts): router (POC vs Neo4j); [`neo4jToGraphDocument.ts`](frontend/src/importers/neo4jToGraphDocument.ts): pure mapping + optionele `labelMapping`; [`neo4jLabelStats.ts`](frontend/src/importers/neo4jLabelStats.ts): wizard-voorbereiding |
| Client API | [`frontend/src/api/graphApi.ts`](frontend/src/api/graphApi.ts): `importGraph` (returns `{ updatedAt, graph }` from `POST /api/import`), `downloadExportedGraph` |
| Store | [`frontend/src/store/graphStore.ts`](frontend/src/store/graphStore.ts): `prepareImport` (parse; Neo4j → `pendingImport` + wizard; POC → `externalJsonToGraphDocument` → `importGraph`), `confirmImport` (Neo4j + mapping → `neo4jExportToGraphDocument` → `importGraph`), `cancelImport`, `pendingImport`; `isLoading` tijdens upload/confirm, niet tijdens open wizard; undo history reset na succesvolle import; `loadGraph` gebruikt `GET /api/graph` |
| Wizard UI | [`frontend/src/components/ImportWizard.tsx`](frontend/src/components/ImportWizard.tsx); gemount vanuit [`App.tsx`](frontend/src/App.tsx) wanneer `pendingImport != null` |
| Toolbar | [`frontend/src/components/Toolbar.tsx`](frontend/src/components/Toolbar.tsx): **↑ Import** (`prepareImport`), **↓ Export** |

### Filtering (view-laag)

Filters verminderen visuele ruis zonder nodes of edges uit het model te verwijderen. Alles blijft in Zustand; alleen wat React Flow tekent wordt beperkt via de `hidden`-vlag.

| Onderdeel | Locatie / gedrag |
| --------- | ---------------- |
| Filtercriteria | [`frontend/src/store/graphStore.ts`](frontend/src/store/graphStore.ts): `nodeTypeVisibility`, `labelFilter`; **niet** onderdeel van undo/redo |
| Zichtbare node-ids | [`frontend/src/utils/graphFilter.ts`](frontend/src/utils/graphFilter.ts): `getVisibleNodeIds` (type-checkboxes + getrimde, case-insensitive substring op `data.label`) |
| Afgeleide rendering | [`frontend/src/components/GraphCanvas.tsx`](frontend/src/components/GraphCanvas.tsx): aparte `useMemo` voor `visibleIds`, `displayNodes` en `displayEdges` met `hidden` |
| UI | [`frontend/src/components/FilterBar.tsx`](frontend/src/components/FilterBar.tsx): checkboxes per type (`component` / `entity` / `event`), zoekveld met korte debounce, **Reset** |

**Edges:** een edge is verborgen als de **source** of **target** node door het filter verborgen is (geen losse kanten). **Opslaan** gebruikt steeds de volledige `nodes` / `edges` uit de store, ongeacht filters. Zichtbaarheid wordt alleen in de view afgeleid (`getVisibleNodeIds` in de canvas); als selectie daardoor op een verborgen node/edge valt, wist [`GraphCanvas.tsx`](frontend/src/components/GraphCanvas.tsx) die selectie via een `useEffect` (geen dubbele filterlogica in de store).

**Nodekleuren en edgelabels (view-laag):** [`ColoredGraphNode.tsx`](frontend/src/components/ColoredGraphNode.tsx) registreert één custom node voor `component` / `entity` / `event` (zelfde component, kleur afhankelijk van `node.type`). [`GraphCanvas.tsx`](frontend/src/components/GraphCanvas.tsx) zet op afgeleide edges `labelStyle` / `labelBgStyle` (o.a. `opacity`) op basis van `selectedNodeId` / `selectedEdgeId`; dit wijzigt het Zustand-model en `graph.json` niet. Buren-dimming, edge-categorie-styling en impact trace zijn eveneens puur view-laag (zie **Canvas styling** hierboven); **impact trace** respecteert dezelfde `visibleIds` als de filter.

### Performance (grotere grafen)

Aanpassingen gericht op lagere **rendering cost**, minder onnodige **state updates** en kortere **interaction latency** bij honderden nodes/edges:

| Onderdeel | Wat er gebeurt |
| --------- | ---------------- |
| Zustand-subscriptions | [`InspectorPanel.tsx`](frontend/src/components/InspectorPanel.tsx): selectors op geselecteerde node/edge en acties i.p.v. de hele store. [`Toolbar.tsx`](frontend/src/components/Toolbar.tsx): object-selector + `zustand/shallow`. [`Toast.tsx`](frontend/src/components/Toast.tsx): alleen `toast` en `clearToast`. |
| Canvas | [`GraphCanvas.tsx`](frontend/src/components/GraphCanvas.tsx): `React.memo`, ge-hoiste statische style-objecten voor React Flow / Controls / MiniMap, gesplitste memo’s voor zichtbaarheid en `displayNodes` / `displayEdges` (edgelabel-opaciteit, selectie/buur-dimming, trace-dimming, categorie-strokes). Impact trace: lokale state, geen store. [`ColoredGraphNode.tsx`](frontend/src/components/ColoredGraphNode.tsx): stabiele `nodeTypes`-map. |
| Drag-hotpath | [`graphStore.ts`](frontend/src/store/graphStore.ts): `position`-wijzigingen uit `onNodesChange` worden per animation frame gebundeld (`requestAnimationFrame`); overige wijzigingen blijven direct. Undo/redo blijft gebaseerd op voltooide acties (o.a. `recordNodeMove` op drag-stop). |
| No-op guards | Zelfde store: overslaan van identieke `selectNode` / `selectEdge`, ongewijzigde filters (`setLabelFilter`, `setNodeTypeVisibility`, `resetViewFilters`), en ongewijzigd node-type in `updateNodeType`. |
| Inspector label-typing | [`InspectorPanel.tsx`](frontend/src/components/InspectorPanel.tsx): debounce (~400 ms) + flush op blur voor node- en edgelabels, zodat undo/history en server **auto-save** niet per toetsaanslag lopen. |

Voor kwantitatieve vergelijking: React DevTools **Profiler** tijdens slepen, filteren en selecteren.

---

## 2-minute demo script

> Prerequisites: both servers running, browser open at http://localhost:5173

**Step 1 — Observe the loaded graph**  
The canvas shows the seed graph (Server A → Server B → Database). Node **colors** reflect semantic **type** (blue / purple / orange). Edges show **direction** (arrow at the target). Edge **labels** stay hidden until you select an edge or one of its nodes. Click a node to see **neighbourhood highlighting** (other nodes and edges dim). The toolbar reads `✓ Synced`.

**Step 2 — Add a node**  
Click **+ Add Node** in the toolbar. A new node labelled "New node" appears near the canvas center. The toolbar shows `● Pending sync` until the change is written to the server, then `✓ Synced`.

**Step 3 — Connect it**  
Hover over an existing node until a handle appears on its edge. Drag from the handle to the new node. An edge labelled "relates_to" is created.

**Step 4 — Edit a label**  
Click the new node to select it. The Inspector panel (right side) shows its fields. Change the **Label** field to `Load Balancer` (the canvas follows what you type; the graph commits after a short pause or when you leave the field, so **Undo** reverses the whole edit, not each letter). Wait for `✓ Synced` if you want the server file updated before refresh.

**Step 5 — Auto layout**  
Click **⊞ Auto Layout**. Dagre rearranges all nodes left-to-right.

**Step 5b — Filter the view (optional)**  
Use the bar under the toolbar: uncheck a **type** or type in **Filter labels…** to hide matching nodes. Incident edges hide automatically. Click **Reset** to clear filters. Filters are view-only and do not trigger a sync.

**Step 5c — Impact trace (optional)**  
Right-click a node and choose **Trace downstream impact**. A banner lists how many nodes are reachable via **outgoing** edges (respecting the current filter). Click **Clear** to return to normal. This does not change saved data or undo history.

**Step 6 — Auto-save**  
Wait until the toolbar shows `✓ Synced` (briefly `◌ Saving…` while the request runs). Persist errors show a toast and a **Sync failed** status; the client retries after a short delay.

**Step 7 — Verify persistence**  
Refresh the browser (Cmd/Ctrl+R). The graph reloads with all changes intact — the new node, the new edge, and the updated label are all present.

**Step 8 — Export and import (optional)**  
Click **↓ Export** to download `graph.json` from the server. Edit a copy or keep it as a fixture. Click **↑ Import** and choose a valid JSON file. **Native** `graph.json` shape: the **Loading graph…** overlay runs immediately through server validation; on success the canvas updates from the API response. **Neo4j-style** export: an **import wizard** opens first (map labels to types, then **Import**); the loading overlay runs only after you confirm. Invalid files show an error toast (conversion errors on the client, or `errors` from the API after validation). Details: [Neo4j-style import JSON](#neo4j-style-import-json-file-only).

**Undo / redo**  
Use **↶ Undo** / **↷ Redo** in the toolbar, or **Ctrl/Cmd+Z**, **Ctrl/Cmd+Y**, and **Ctrl/Cmd+Shift+Z**. See [POC implementatie](#poc-implementatie) for details. History is cleared when you reload the page, run **↑ Import**, or call `loadGraph` again.

---

## Out of scope (not implemented)

- Auth, roles, multi-user
- Real-time sync
- **Live** database connectivity (no Neo4j driver or server-side graph DB in the POC). **File-based** import of Neo4j-shaped JSON **is** supported; see [Neo4j-style import JSON](#neo4j-style-import-json-file-only).
- Rich theming beyond type-based node colors and on-demand edge labels
- Virtualisatie of andere technieken voor grafen met duizenden nodes op één scherm (de POC optimaliseert wel subscriptions en drag-updates)
