# Reality Error · The Matrix

The browser prototype is served from the repository root on GitHub Pages. Use Node 22+ for the build and Python 3 for the local server.

```sh
npm test
npm run build
python3 -m http.server 8000 --directory dist
```

Open [the local build](http://localhost:8000). Move with WASD, arrow keys or the joystick. Drag the city view to look, pinch or use the zoom buttons, and tap the city or press E to interact. With **Tap to place** active, tap visible ground before spawning or moving an edited object.

Try “Create a black hole above the city”, “Turn gravity upside down”, “Make the buildings transparent”, “Spawn ten new NPCs”, “Transform the river into a glowing river”, or “Create a floating island”. The offline editor recognizes a finite set of settings, catalog assets and effects. Spawn operations can combine model, label, tint, scale, count and location.

Browser saves are per origin. Export a JSON snapshot for transfer between devices. The format is versioned, and world coordinates are in metres with +Y up, allowing an adapter to consume validated operations and snapshots in another engine. The separate Unity prototype remains in the Unity directory.

## Optional model endpoint

Run the planner separately from GitHub Pages. It supports the OpenAI-compatible chat-completions API, including model servers that implement JSON response format and the model listing endpoint. For a locally running Ollama-compatible API, set your installed model ID and start the planner.

```sh
REALITY_AI_MODEL=your-installed-model-id npm run ai
```

On the local build, connect `http://127.0.0.1:8787/plan` in the AI panel. For remote use, provide an HTTPS reverse proxy and set `REALITY_AI_BASE_URL`, `REALITY_AI_MODEL`, `REALITY_AI_KEY` and `REALITY_APP_ORIGINS` on the planner host. Set the last value to the exact allowed browser origins, with no trailing slash. The default listener is loopback-only. For a shared or publicly reachable endpoint use the host's authentication/access controls and request quotas. The planner limits requests and concurrency, and the browser validates every returned plan again before applying it.

The model interprets and plans. Execution, asset resolution, citizen scheduling, simulation verification and performance tuning run locally. Asset resolution uses the bundled models and a pinned Kenney catalog. Use **Find and place** in the Asset library to locate and import an approved external GLB. The browser checks the catalog entry, file size, embedded resources and geometry budget before placement. External imports and restoring snapshots that use them require a network connection unless they are already loaded. The city uses a compact district and stylized models. Some outskirts are exterior-only. The solver uses a ground-level navigation mesh with separate player stair height handling. Student models use scaled adult rigs, and sitting and sleep use pose adjustments.

## Runtime verification

Open **Debugging terminal** to see actual asset and operation results. **Verify scene** checks object transforms, population and environment state. Performance metrics report frame rate, canvas resolution, draw calls and available memory counters. Append `?renderer=webgl` to force the fallback for comparison.
