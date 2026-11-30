
import Head from "next/head";
import { useEffect, useMemo, useRef, useState } from "react";

const STORAGE_KEY = "storyboard-editor-v1";

const uid = () =>
  Math.random().toString(36).slice(2, 10);

const initialProject = {
  settings: {
    rows: 2,
    cols: 2,
    width: 800,
    height: 600,
    gap: 12,
    rowSizes: [1, 1],
    colSizes: [1, 1],
    background: "#ffffff",
    stroke: "#171717",
    fill: "none",
    strokeWidth: 4,
    fontSize: 28,
  },
  objects: [],
  panels: Array.from({ length: 4 }, () => ({
    instances: [],
    items: [],
  })),
};

function resizeArray(arr, length) {
  return Array.from(
    { length },
    (_, i) => arr[i] || 1
  );
}

function Shape({ item }) {
  const common = {
    stroke: item.stroke,
    strokeWidth: item.strokeWidth,
    fill: item.fill || "none",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    vectorEffect: "non-scaling-stroke",
  };

  switch (item.type) {
    case "path":
      return (
        <polyline
          points={item.points.map(p => `${p.x},${p.y}`).join(" ")}
          fill="none"
          {...common}
        />
      );

    case "rect":
      return (
        <rect
          x={Math.min(item.x1, item.x2)}
          y={Math.min(item.y1, item.y2)}
          width={Math.abs(item.x2 - item.x1)}
          height={Math.abs(item.y2 - item.y1)}
          {...common}
        />
      );

    case "ellipse":
      return (
        <ellipse
          cx={(item.x1 + item.x2) / 2}
          cy={(item.y1 + item.y2) / 2}
          rx={Math.abs(item.x2 - item.x1) / 2}
          ry={Math.abs(item.y2 - item.y1) / 2}
          {...common}
        />
      );

    case "line":
      return (
        <line
          x1={item.x1}
          y1={item.y1}
          x2={item.x2}
          y2={item.y2}
          {...common}
        />
      );

    case "arrow":
      return (
        <g {...common} fill="none">
          <line
            x1={item.x1}
            y1={item.y1}
            x2={item.x2}
            y2={item.y2}
          />
          <polyline
            points={[
              `${item.x2 - 12},${item.y2 - 8}`,
              `${item.x2},${item.y2}`,
              `${item.x2 - 12},${item.y2 + 8}`,
            ].join(" ")}
          />
        </g>
      );

    case "text":
      return (
        <text
          x={item.x1}
          y={item.y1}
          fontSize={item.fontSize || 28}
          fill={item.stroke}
          stroke="none"
        >
          {item.text}
        </text>
      );

    default:
      return null;
  }
}

function ObjectInstance({
  object,
  instance,
  selected,
  onSelect,
}) {
  if (!object || instance.visible === false) return null;

  return (
    <g
      transform={`translate(${instance.x} ${instance.y}) rotate(${instance.rotation || 0}) scale(${instance.scale || 1})`}
      onClick={e => {
        e.stopPropagation();
        onSelect();
      }}
      style={{ cursor: "pointer" }}
    >
      {object.items.map((item, i) => (
        <Shape key={i} item={item} />
      ))}

      {selected && (
        <rect
          x={-3}
          y={-3}
          width={1}
          height={1}
          fill="none"
          stroke="#2563eb"
          strokeDasharray="3 2"
        />
      )}
    </g>
  );
}

function exportShape(item) {
  const esc = value =>
    String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&apos;",
    }[c]));

  const strokeStyle =
    `stroke="${esc(item.stroke)}" ` +
    `stroke-width="${item.strokeWidth}" ` +
    `stroke-linecap="round" stroke-linejoin="round"`;

  switch (item.type) {
    case "path":
      return `<polyline points="${item.points.map(p => `${p.x},${p.y}`).join(" ")}" ${strokeStyle} fill="none"/>`;

    case "rect":
      return `<rect x="${Math.min(item.x1,item.x2)}" y="${Math.min(item.y1,item.y2)}" width="${Math.abs(item.x2-item.x1)}" height="${Math.abs(item.y2-item.y1)}" ${strokeStyle} fill="${esc(item.fill || "none")}"/>`;

    case "ellipse":
      return `<ellipse cx="${(item.x1+item.x2)/2}" cy="${(item.y1+item.y2)/2}" rx="${Math.abs(item.x2-item.x1)/2}" ry="${Math.abs(item.y2-item.y1)/2}" ${strokeStyle} fill="${esc(item.fill || "none")}"/>`;

    case "line":
      return `<line x1="${item.x1}" y1="${item.y1}" x2="${item.x2}" y2="${item.y2}" ${strokeStyle}/>`;

    case "arrow":
      return `<g ${strokeStyle} fill="none"><line x1="${item.x1}" y1="${item.y1}" x2="${item.x2}" y2="${item.y2}"/><polyline points="${item.x2-12},${item.y2-8} ${item.x2},${item.y2} ${item.x2-12},${item.y2+8}"/></g>`;

    case "text":
      return `<text x="${item.x1}" y="${item.y1}" font-size="${item.fontSize || 28}" fill="${esc(item.stroke)}">${esc(item.text)}</text>`;

    default:
      return "";
  }
}

function renderSvgToPng(svgMarkup, width, height, background) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(
      new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" })
    );
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(url);

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");

      if (!context) {
        reject(new Error("Could not create an image canvas."));
        return;
      }

      try {
        context.fillStyle = background;
        context.fillRect(0, 0, width, height);
        context.drawImage(image, 0, 0, width, height);
        canvas.toBlob(blob => {
          if (!blob) {
            reject(new Error("Could not encode the panel as PNG."));
            return;
          }

          resolve(blob);
        }, "image/png");
      } catch (error) {
        reject(error);
      }
    };

    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not render the panel artwork."));
    };
    image.src = url;
  });
}

export default function Draw() {
  const [project, setProject] = useState(initialProject);
  const [hydrated, setHydrated] = useState(false);
  const [history, setHistory] = useState([]);
  const [future, setFuture] = useState([]);

  const [activePanel, setActivePanel] = useState(0);
  const [activeTab, setActiveTab] = useState("config");
  const [selectedObject, setSelectedObject] = useState(null);
  const [selectedInstance, setSelectedInstance] = useState(null);

  const [tool, setTool] = useState("select");
  const [mode, setMode] = useState("idle");
  const [draftObject, setDraftObject] = useState(null);
  const [drawing, setDrawing] = useState(null);
  const [editingName, setEditingName] = useState("");

  const [exportScale, setExportScale] = useState(2);
  const [copyStatus, setCopyStatus] = useState("");
  const [saved, setSaved] = useState(true);

  const svgRefs = useRef([]);

  const { settings, objects, panels } = project;
  const activePanelData = panels[activePanel];

  useEffect(() => {
    try {
      const savedProject = localStorage.getItem(STORAGE_KEY);
      if (savedProject) {
        const parsed = JSON.parse(savedProject);
        setProject(parsed);
      }
    } catch (e) {
      console.error("Could not restore project", e);
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
      setSaved(true);
    } catch (e) {
      setSaved(false);
      console.error("Browser storage unavailable or full", e);
    }
  }, [project, hydrated]);

  const commit = next => {
    setHistory(prev => [...prev.slice(-49), project]);
    setFuture([]);
    setProject(next);
    setSaved(false);
  };

  const clearAndReset = () => {
    if (!window.confirm("Clear all panel drawings and objects, and reset the canvas to defaults? This can be undone.")) {
      return;
    }

    commit({
      ...initialProject,
      settings: {
        ...initialProject.settings,
        rowSizes: [...initialProject.settings.rowSizes],
        colSizes: [...initialProject.settings.colSizes],
      },
      objects: [],
      panels: initialProject.panels.map(() => ({
        instances: [],
        items: [],
      })),
    });

    setActivePanel(0);
    setActiveTab("config");
    setSelectedObject(null);
    setSelectedInstance(null);
    setTool("select");
    setMode("idle");
    setDraftObject(null);
    setDrawing(null);
    setEditingName("");
    setExportScale(2);
    setCopyStatus("");
  };

  const updateSettings = patch => {
    const nextSettings = {
      ...settings,
      ...patch,
    };

    let nextPanels = panels;

    if (
      patch.rows !== undefined ||
      patch.cols !== undefined
    ) {
      const count = nextSettings.rows * nextSettings.cols;

      nextPanels = Array.from(
        { length: count },
        (_, i) => panels[i] || { instances: [], items: [] }
      );

      setActivePanel(p => Math.min(p, count - 1));
    }

    commit({
      ...project,
      settings: nextSettings,
      panels: nextPanels,
    });
  };

  const undo = () => {
    if (!history.length) return;
    setFuture(prev => [project, ...prev]);
    setProject(history[history.length - 1]);
    setHistory(prev => prev.slice(0, -1));
  };

  const redo = () => {
    if (!future.length) return;
    setHistory(prev => [...prev, project]);
    setProject(future[0]);
    setFuture(prev => prev.slice(1));
  };

  const getPosition = (event, index) => {
    const svg = svgRefs.current[index];
    const rect = svg.getBoundingClientRect();

    return {
      x: (event.clientX - rect.left) / rect.width * settings.width,
      y: (event.clientY - rect.top) / rect.height * settings.height,
    };
  };

  const startObject = () => {
    setMode("create");
    setDraftObject({
      id: uid(),
      name: `Object ${objects.length + 1}`,
      items: [],
    });
    setSelectedObject(null);
    setSelectedInstance(null);
    setTool("freehand");
  };

  const finishObject = () => {
    if (!draftObject?.items.length) {
      setMode("idle");
      setDraftObject(null);
      return;
    }

    const instance = {
      objectId: draftObject.id,
      x: 0,
      y: 0,
      scale: 1,
      rotation: 0,
      visible: true,
    };

    commit({
      ...project,
      objects: [...objects, draftObject],
      panels: panels.map((panel, i) =>
        i === activePanel
          ? { ...panel, instances: [...panel.instances, instance] }
          : panel
      ),
    });

    setSelectedObject(draftObject.id);
    setSelectedInstance(draftObject.id);
    setMode("idle");
    setDraftObject(null);
    setTool("select");
  };

  const beginEdit = objectId => {
    if (mode !== "idle") return;

    const object = objects.find(o => o.id === objectId);
    if (!object) return;

    setDraftObject(JSON.parse(JSON.stringify(object)));
    setEditingName(object.name);
    setSelectedObject(object.id);
    setSelectedInstance(object.id);
    setMode("edit");
    setTool("freehand");
    setActiveTab("drawing");
  };

  const saveEdit = () => {
    if (!draftObject) return;

    commit({
      ...project,
      objects: objects.map(o =>
        o.id === draftObject.id
          ? { ...draftObject, name: editingName || draftObject.name }
          : o
      ),
    });

    setDraftObject(null);
    setMode("idle");
    setTool("select");
  };

  const cancelEdit = () => {
    setDraftObject(null);
    setMode("idle");
    setTool("select");
  };

  const addObjectToPanel = (objectId, panelIndex) => {
    const exists = panels[panelIndex].instances.some(
      i => i.objectId === objectId
    );

    if (exists) return;

    const instance = {
      objectId,
      x: 0,
      y: 0,
      scale: 1,
      rotation: 0,
      visible: true,
    };

    commit({
      ...project,
      panels: panels.map((p, i) =>
        i === panelIndex
          ? { ...p, instances: [...p.instances, instance] }
          : p
      ),
    });
  };

  const addToAll = objectId => {
    commit({
      ...project,
      panels: panels.map(p => ({
        ...p,
        instances: p.instances.some(i => i.objectId === objectId)
          ? p.instances
          : [...p.instances, {
              objectId,
              x: 0,
              y: 0,
              scale: 1,
              rotation: 0,
              visible: true,
            }],
      })),
    });
  };

  const removeObject = (objectId, everywhere = false) => {
    commit({
      ...project,
      objects: everywhere
        ? objects.filter(object => object.id !== objectId)
        : objects,
      panels: panels.map((panel, index) => ({
        ...panel,
        instances: panel.instances.filter(instance =>
          instance.objectId !== objectId ||
          (!everywhere && index !== activePanel)
        ),
      })),
    });

    if (selectedObject === objectId) setSelectedObject(null);
    if (selectedInstance === objectId) setSelectedInstance(null);
    if (draftObject?.id === objectId) cancelEdit();
  };

  const updateInstance = (objectId, patch) => {
    commit({
      ...project,
      panels: panels.map((p, i) =>
        i === activePanel
          ? {
              ...p,
              instances: p.instances.map(instance =>
                instance.objectId === objectId
                  ? { ...instance, ...patch }
                  : instance
              ),
            }
          : p
      ),
    });
  };

  const moveLayer = (objectId, direction) => {
    const instances = [...panels[activePanel].instances];
    const index = instances.findIndex(i => i.objectId === objectId);
    const target = index + direction;

    if (index < 0 || target < 0 || target >= instances.length) return;

    [instances[index], instances[target]] =
      [instances[target], instances[index]];

    commit({
      ...project,
      panels: panels.map((p, i) =>
        i === activePanel ? { ...p, instances } : p
      ),
    });
  };

  const addItem = (item, panelIndex = activePanel) => {
    if (mode === "create" || mode === "edit") {
      setDraftObject(prev => ({
        ...prev,
        items: [...prev.items, item],
      }));
      return;
    }

    if (mode === "idle") {
      commit({
        ...project,
        panels: panels.map((panel, index) =>
          index === panelIndex
            ? { ...panel, items: [...(panel.items || []), item] }
            : panel
        ),
      });
    }
  };

  const pointerDown = (event, index) => {
    if (tool === "select") return;

    const pos = getPosition(event, index);

    if (tool === "text") {
      const text = window.prompt("Enter text");
      if (!text) return;

      addItem({
        type: "text",
        x1: pos.x,
        y1: pos.y,
        text,
        stroke: settings.stroke,
        strokeWidth: settings.strokeWidth,
        fontSize: settings.fontSize || 28,
        fill: settings.fill,
      }, index);
      return;
    }

    setDrawing({
      panelIndex: index,
      start: pos,
      points: [pos],
      current: pos,
    });

    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const pointerMove = (event, index) => {
    if (!drawing) return;

    const pos = getPosition(event, index);

    setDrawing(prev => ({
      ...prev,
      current: pos,
      points: tool === "freehand"
        ? [...prev.points, pos]
        : prev.points,
    }));
  };

  const pointerUp = () => {
    if (!drawing) return;

    const { panelIndex, start, current, points } = drawing;
    let item = null;

    const common = {
      stroke: settings.stroke,
      strokeWidth: settings.strokeWidth,
      fill: settings.fill,
    };

    if (tool === "freehand") {
      item = {
        type: "path",
        points,
        ...common,
      };
    } else {
      item = {
        type: tool,
        x1: start.x,
        y1: start.y,
        x2: current.x,
        y2: current.y,
        ...common,
      };
    }

    addItem(item, panelIndex);
    setDrawing(null);
  };

  const addToDraft = item => {
    if (draftObject) {
      setDraftObject(prev => ({
        ...prev,
        items: [...prev.items, item],
      }));
    }
  };

  const activeObjects = mode === "edit"
    ? draftObject?.items || []
    : mode === "create"
      ? draftObject?.items || []
      : [];

  const selectedObjectData = objects.find(
    o => o.id === selectedObject
  );

  const selectedInstanceData = activePanelData?.instances.find(
    i => i.objectId === selectedInstance
  );

  const renderItems = items => items.map((item, i) => (
    <Shape key={i} item={item} />
  ));

  const getPanelContent = panel => {
    const instanceContent = panel.instances.map(instance => {
      const object = objects.find(o => o.id === instance.objectId);
      if (!object || instance.visible === false) return "";

      return `<g transform="translate(${instance.x} ${instance.y}) rotate(${instance.rotation || 0}) scale(${instance.scale || 1})">${object.items.map(exportShape).join("")}</g>`;
    }).join("");

    return instanceContent + (panel.items || []).map(exportShape).join("");
  };

  const buildStoryboardSvg = scale => {
    const { width, height, gap, rows, cols, rowSizes, colSizes } = settings;

    const colTotal = colSizes.slice(0, cols).reduce((a, b) => a + b, 0);
    const rowTotal = rowSizes.slice(0, rows).reduce((a, b) => a + b, 0);

    const widths = colSizes.slice(0, cols).map(v => width * v / colTotal);
    const heights = rowSizes.slice(0, rows).map(v => height * v / rowTotal);

    const totalWidth = widths.reduce((a,b) => a+b, 0) + gap * (cols - 1);
    const totalHeight = heights.reduce((a,b) => a+b, 0) + gap * (rows - 1);

    const xPositions = widths.map((_, i) =>
      widths.slice(0, i).reduce((a,b) => a+b, 0) + gap * i
    );
    const yPositions = heights.map((_, i) =>
      heights.slice(0, i).reduce((a,b) => a+b, 0) + gap * i
    );

    let panelsMarkup = "";

    panels.forEach((panel, index) => {
      const row = Math.floor(index / cols);
      const col = index % cols;
      if (row >= rows) return;

      const x = xPositions[col];
      const y = yPositions[row];
      const w = widths[col];
      const h = heights[row];

      const content = getPanelContent(panel);

      panelsMarkup += `
        <svg x="${x}" y="${y}" width="${w}" height="${h}"
          viewBox="0 0 ${settings.width} ${settings.height}"
          preserveAspectRatio="none">
          <rect width="${settings.width}" height="${settings.height}"
            fill="${settings.background}"/>
          ${content}
          <rect x="1" y="1" width="${settings.width - 2}"
            height="${settings.height - 2}" fill="none"
            stroke="#333" stroke-width="2"/>
        </svg>`;
    });

    const output = `
      <svg xmlns="http://www.w3.org/2000/svg"
        width="${totalWidth * scale}"
        height="${totalHeight * scale}"
        viewBox="0 0 ${totalWidth} ${totalHeight}">
        <rect width="100%" height="100%" fill="${settings.background}"/>
        ${panelsMarkup}
      </svg>`;

    return {
      svg: output,
      width: totalWidth * scale,
      height: totalHeight * scale,
    };
  };

  const exportStoryboard = () => {
    const scale = Number(exportScale);
    const { svg, width, height } = buildStoryboardSvg(scale);
    const blob = new Blob([svg], {
      type: "image/svg+xml;charset=utf-8",
    });

    const url = URL.createObjectURL(blob);
    const img = new Image();

    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      ctx.fillStyle = settings.background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, width, height);

      canvas.toBlob(blob => {
        if (!blob) return;

        const link = document.createElement("a");
        const pngUrl = URL.createObjectURL(blob);
        link.href = pngUrl;
        link.download = `storyboard-${scale}x.png`;
        link.click();

        URL.revokeObjectURL(pngUrl);
        URL.revokeObjectURL(url);
      }, "image/png");
    };

    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  };

  const copySvgToClipboard = async (svg, width, height, label) => {
    if (
      typeof navigator === "undefined" ||
      !navigator.clipboard?.write ||
      typeof ClipboardItem === "undefined"
    ) {
      setCopyStatus("Image copying is not supported by this browser.");
      return;
    }

    setCopyStatus(`Copying ${label.toLowerCase()}...`);
    try {
      const pngBlob = renderSvgToPng(
        svg,
        width,
        height,
        settings.background
      );
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": pngBlob }),
      ]);
      setCopyStatus(`${label} copied to clipboard.`);
    } catch (error) {
      console.error(`Could not copy ${label.toLowerCase()} to clipboard`, error);
      const message = error instanceof Error
        ? error.message
        : "Clipboard access was denied.";
      setCopyStatus(`Could not copy ${label.toLowerCase()}: ${message}`);
    }
  };

  const copyPanel = () => {
    const panel = panels[activePanel];
    if (!panel) {
      setCopyStatus("Select a panel to copy.");
      return;
    }

    const scale = Number(exportScale);
    const width = settings.width * scale;
    const height = settings.height * scale;
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg"
        width="${width}" height="${height}"
        viewBox="0 0 ${settings.width} ${settings.height}">
        <rect width="${settings.width}" height="${settings.height}"
          fill="${settings.background}"/>
        ${getPanelContent(panel)}
      </svg>`;

    return copySvgToClipboard(svg, width, height, `Panel ${activePanel + 1}`);
  };

  const copyStoryboard = () => {
    const { svg, width, height } = buildStoryboardSvg(Number(exportScale));
    return copySvgToClipboard(svg, width, height, "Storyboard");
  };

  const panelStyle = {
    display: "grid",
    gridTemplateColumns: `repeat(${settings.cols}, minmax(0, 1fr))`,
    gridTemplateRows: `repeat(${settings.rows}, minmax(0, 1fr))`,
    gap: settings.gap,
    width: "100%",
    aspectRatio: `${settings.width} / ${settings.height}`,
    padding: 2,
  };

  const styles = {
    app: {
      maxWidth: 1400,
      padding: 16,
    },
    section: {
      border: "1px solid #333",
      borderRadius: 10,
      padding: 14,
    },
    controls: {
      display: "flex",
      flexWrap: "wrap",
      gap: 12,
      marginTop: 12,
    },
    input: {
      width: "auto",
      minWidth: 88,
    },
    tabs: {
      display: "flex",
      flexWrap: "wrap",
      gap: 8,
      marginTop: 14,
      paddingBottom: 10,
      borderBottom: "1px solid #333",
    },
    label: {
      display: "flex",
      alignItems: "center",
      gap: 6,
      flexWrap: "wrap",
    },
  };

  const Button = ({ children, active, onClick, disabled }) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );

  return (
    <>
      <Head>
        <title>Storyboard Studio</title>
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1"
        />
        <meta
          name="description"
          content="A lightweight visual storyboard editor"
        />
      </Head>

      <main style={styles.app}>
        <h1 style={{ marginBottom: 4, order: -2 }}>Storyboard Studio</h1>
        <p style={{ color: "#aaa", fontSize: 14, marginTop: 0, order: -2 }}>
          Create reusable objects and compose visual stories.
          <span style={{ marginLeft: 10 }}>
            {saved ? "✓ Saved" : "Saving..."}
          </span>
        </p>

        <nav
          aria-label="Editor sections"
          style={{ ...styles.tabs, order: 0 }}
        >
          {[
            ["config", "Canvas config"],
            ["drawing", "Drawing styles"],
            ["library", "Object library"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={activeTab === value}
              onClick={() => setActiveTab(value)}
              style={{
                ...(activeTab === value ? styles.activeButton : {}),
              }}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* Layout settings */}
        {activeTab === "config" && <section style={styles.section}>
          <h3>Canvas & Layout</h3>
          <div style={styles.controls}>
            <label style={styles.label}>
              Rows
              <input
                style={styles.input}
                type="number"
                min="1"
                max="8"
                value={settings.rows}
                onChange={e => updateSettings({
                  rows: Math.max(1, Math.min(8, Number(e.target.value))),
                  rowSizes: resizeArray(settings.rowSizes, Math.max(1, Math.min(8, Number(e.target.value)))),
                })}
              />
            </label>

            <label style={styles.label}>
              Columns
              <input
                style={styles.input}
                type="number"
                min="1"
                max="8"
                value={settings.cols}
                onChange={e => updateSettings({
                  cols: Math.max(1, Math.min(8, Number(e.target.value))),
                  colSizes: resizeArray(settings.colSizes, Math.max(1, Math.min(8, Number(e.target.value)))),
                })}
              />
            </label>

            <label style={styles.label}>
              Canvas width
              <input
                style={styles.input}
                type="number"
                min="100"
                value={settings.width}
                onChange={e => updateSettings({ width: Math.max(100, Number(e.target.value)) })}
              />
            </label>

            <label style={styles.label}>
              Canvas height
              <input
                style={styles.input}
                type="number"
                min="100"
                value={settings.height}
                onChange={e => updateSettings({ height: Math.max(100, Number(e.target.value)) })}
              />
            </label>

            <label style={styles.label}>
              Gap (px)
              <input
                style={styles.input}
                type="number"
                min="0"
                value={settings.gap}
                onChange={e => updateSettings({ gap: Math.max(0, Number(e.target.value)) })}
              />
            </label>
          </div>

          <h4>Column proportions</h4>
          <div style={styles.controls}>
            {settings.colSizes.slice(0, settings.cols).map((v, i) => (
              <label key={i} style={styles.label}>
                Column {i + 1}
                <input
                  style={styles.input}
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={v}
                  onChange={e => {
                    const next = [...settings.colSizes];
                    next[i] = Math.max(0.1, Number(e.target.value));
                    updateSettings({ colSizes: next });
                  }}
                />
              </label>
            ))}
          </div>

          <h4>Row proportions</h4>
          <div style={styles.controls}>
            {settings.rowSizes.slice(0, settings.rows).map((v, i) => (
              <label key={i} style={styles.label}>
                Row {i + 1}
                <input
                  style={styles.input}
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={v}
                  onChange={e => {
                    const next = [...settings.rowSizes];
                    next[i] = Math.max(0.1, Number(e.target.value));
                    updateSettings({ rowSizes: next });
                  }}
                />
              </label>
            ))}
          </div>
        </section>}

        {/* Drawing toolbar */}
        {activeTab === "drawing" && <section style={styles.section}>
          <h3>Drawing tools</h3>
          <p>Draw directly on the active panel, or start an object to create reusable artwork.</p>
          <div style={styles.controls}>
            {[
              ["select", "Select"],
              ["freehand", "Freehand"],
              ["rect", "Rectangle"],
              ["ellipse", "Ellipse"],
              ["line", "Line"],
              ["arrow", "Arrow"],
              ["text", "Text"],
            ].map(([value, label]) => (
              <Button
                key={value}
                active={tool === value}
                onClick={() => setTool(value)}
              >
                {label}
              </Button>
            ))}

            <Button
              onClick={undo}
              disabled={!history.length}
            >
              ↶ Undo
            </Button>
            <Button
              onClick={redo}
              disabled={!future.length}
            >
              ↷ Redo
            </Button>
          </div>

          <div style={{ ...styles.controls, marginTop: 12 }}>
            <label style={styles.label}>
              Stroke
              <input
                type="color"
                value={settings.stroke}
                onChange={e => updateSettings({ stroke: e.target.value })}
              />
            </label>

            <label style={styles.label}>
              Fill
              <input
                type="color"
                value={settings.fill === "none" ? "#ffffff" : settings.fill}
                onChange={e => updateSettings({ fill: e.target.value })}
              />
            </label>

            <Button
              onClick={() => updateSettings({ fill: "none" })}
              active={settings.fill === "none"}
            >
              No fill
            </Button>

            <label style={styles.label}>
              Stroke width
              <input
                style={styles.input}
                type="number"
                min="1"
                max="40"
                value={settings.strokeWidth}
                onChange={e => updateSettings({
                  strokeWidth: Math.max(1, Number(e.target.value)),
                })}
              />
            </label>

            {tool === "text" && (
              <label style={styles.label}>
                Text size
                <input
                  style={styles.input}
                  type="number"
                  min="8"
                  max="200"
                  value={settings.fontSize || 28}
                  onChange={e => updateSettings({
                    fontSize: Math.max(8, Math.min(200, Number(e.target.value))),
                  })}
                />
              </label>
            )}

            <label style={styles.label}>
              Background
              <input
                type="color"
                value={settings.background}
                onChange={e => updateSettings({ background: e.target.value })}
              />
            </label>

            <Button
              onClick={() => updateSettings({ background: "#ffffff" })}
            >
              White background
            </Button>
          </div>
        </section>}

        {/* Object creation */}
        {activeTab === "drawing" && <section style={styles.section}>
          <h3>Object creation</h3>
          <div style={styles.controls}>
            {mode === "idle" && (
              <Button
                active
                onClick={startObject}
              >
                + Start object
              </Button>
            )}

            {mode === "create" && (
              <>
                <span>Creating: {draftObject?.name}</span>
                <Button active onClick={finishObject}>
                  Finish object
                </Button>
                <Button onClick={cancelEdit}>
                  Cancel
                </Button>
              </>
            )}

            {mode === "edit" && (
              <>
                <span>Editing globally: {draftObject?.name}</span>
                <input
                  style={styles.input}
                  value={editingName}
                  onChange={e => setEditingName(e.target.value)}
                  placeholder="Object name"
                />
                <Button active onClick={saveEdit}>
                  Stop editing & save globally
                </Button>
                <Button onClick={cancelEdit}>
                  Discard changes
                </Button>
              </>
            )}
          </div>

          {mode !== "idle" && (
            <p style={{ fontSize: 13, color: "#aaa" }}>
              Draw multiple shapes or strokes. They will be grouped
              into one reusable object.
            </p>
          )}
        </section>}

        {/* Panels */}
        <section style={{ ...styles.section, order: -1 }}>
          <h3>Storyboard</h3>
          <div style={panelStyle}>
            {panels.map((panel, index) => (
              <div
                key={index}
                onClick={() => setActivePanel(index)}
                style={{
                  position: "relative",
                  minWidth: 0,
                  minHeight: 0,
                  overflow: "hidden",
                  background: settings.background,
                  outline: activePanel === index
                    ? "2px solid #666"
                    : "1px solid #333",
                  touchAction: "none",
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    zIndex: 2,
                    top: 5,
                    left: 7,
                    fontSize: 11,
                    color: "#bbb",
                    pointerEvents: "none",
                  }}
                >
                  Panel {index + 1}
                </span>

                <svg
                  ref={el => svgRefs.current[index] = el}
                  viewBox={`0 0 ${settings.width} ${settings.height}`}
                  preserveAspectRatio="none"
                  width="100%"
                  height="100%"
                  onPointerDown={e => {
                    setActivePanel(index);
                    pointerDown(e, index);
                  }}
                  onPointerMove={e => pointerMove(e, index)}
                  onPointerUp={pointerUp}
                  onPointerCancel={pointerUp}
                  style={{
                    display: "block",
                    touchAction: "none",
                    cursor: tool === "select" ? "default" : "crosshair",
                  }}
                >
                  <rect
                    width={settings.width}
                    height={settings.height}
                    fill={settings.background}
                  />

                  {panel.instances.map(instance => {
                    const object = objects.find(
                      o => o.id === instance.objectId
                    );
                    const renderedObject = mode === "edit" &&
                      draftObject?.id === instance.objectId
                      ? draftObject
                      : object;

                    return (
                      <ObjectInstance
                        key={instance.objectId}
                        object={renderedObject}
                        instance={instance}
                        selected={selectedInstance === instance.objectId}
                        onSelect={() => {
                          setActivePanel(index);
                          setSelectedObject(instance.objectId);
                          setSelectedInstance(instance.objectId);
                        }}
                      />
                    );
                  })}

                  {(panel.items || []).map((item, itemIndex) => (
                    <Shape key={`panel-item-${itemIndex}`} item={item} />
                  ))}

                  {mode === "create" &&
                    index === activePanel &&
                    renderItems(activeObjects)}

                  {drawing && index === drawing.panelIndex && (
                    <Shape
                      item={
                        tool === "freehand"
                          ? {
                              type: "path",
                              points: drawing.points,
                              stroke: settings.stroke,
                              strokeWidth: settings.strokeWidth,
                              fill: "none",
                            }
                          : {
                              type: tool,
                              x1: drawing.start.x,
                              y1: drawing.start.y,
                              x2: drawing.current.x,
                              y2: drawing.current.y,
                              stroke: settings.stroke,
                              strokeWidth: settings.strokeWidth,
                              fill: settings.fill,
                            }
                      }
                    />
                  )}
                </svg>
              </div>
            ))}
          </div>

          <div style={{ ...styles.controls, marginTop: 12 }}>
            {panels.map((_, i) => (
              <Button
                key={i}
                active={activePanel === i}
                onClick={() => setActivePanel(i)}
              >
                Panel {i + 1}
              </Button>
            ))}
          </div>
        </section>

        {/* Object library */}
        {activeTab === "library" && <section style={styles.section}>
          <h3>Object Library</h3>
          {objects.length === 0 && (
            <p style={{ color: "#aaa", fontSize: 14 }}>
              No objects yet. Select a panel and start creating an object.
            </p>
          )}

          <div style={{ display: "grid", gap: 8 }}>
            {objects.map(object => {
              const inPanel = panels[activePanel].instances.some(
                i => i.objectId === object.id
              );

              return (
                <div
                  key={object.id}
                  style={{
                    border: selectedObject === object.id
                      ? "2px solid #666"
                      : "1px solid #333",
                    padding: 10,
                    borderRadius: 7,
                  }}
                >
                  <div style={styles.controls}>
                    <strong>{object.name}</strong>
                    <span style={{ fontSize: 12, color: "#aaa" }}>
                      {object.items.length} elements
                    </span>

                    <Button
                      active={selectedObject === object.id}
                      onClick={() => {
                        setSelectedObject(object.id);
                        setSelectedInstance(object.id);
                      }}
                    >
                      Select
                    </Button>

                    <Button
                      onClick={() => addObjectToPanel(object.id, activePanel)}
                      disabled={inPanel}
                    >
                      {inPanel ? "Already in panel" : "Add to this panel"}
                    </Button>

                    <Button onClick={() => addToAll(object.id)}>
                      Add to all panels
                    </Button>

                    <Button
                      onClick={() => {
                        beginEdit(object.id);
                      }}
                      disabled={mode !== "idle"}
                    >
                      Start editing globally
                    </Button>

                    <Button
                      onClick={() => removeObject(object.id)}
                      disabled={!inPanel}
                    >
                      Remove from this panel
                    </Button>

                    <Button
                      onClick={() => {
                        if (window.confirm("Delete this object from the library and all panels?")) {
                          removeObject(object.id, true);
                        }
                      }}
                    >
                      Delete from library and all panels
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>}

        {/* Panel objects */}
        {activeTab === "library" && <section style={styles.section}>
          <h3>Panel {activePanel + 1} — Objects & Layers</h3>

          {activePanelData.instances.length === 0 && (
            <p style={{ color: "#aaa", fontSize: 14 }}>
              This panel has no objects.
            </p>
          )}

          {[...activePanelData.instances].reverse().map(instance => {
            const object = objects.find(
              o => o.id === instance.objectId
            );

            if (!object) return null;

            return (
              <div
                key={instance.objectId}
                style={{
                  border: selectedInstance === instance.objectId
                    ? "2px solid #666"
                    : "1px solid #333",
                  borderRadius: 7,
                  padding: 10,
                  marginBottom: 8,
                }}
              >
                <div style={styles.controls}>
                  <Button
                    active={selectedInstance === instance.objectId}
                    onClick={() => {
                      setSelectedInstance(instance.objectId);
                      setSelectedObject(instance.objectId);
                    }}
                  >
                    {object.name}
                  </Button>

                  <Button
                    onClick={() => updateInstance(instance.objectId, {
                      visible: instance.visible === false,
                    })}
                  >
                    {instance.visible === false ? "Show" : "Hide"}
                  </Button>

                  <Button onClick={() => moveLayer(instance.objectId, 1)}>
                    Bring forward
                  </Button>

                  <Button onClick={() => moveLayer(instance.objectId, -1)}>
                    Send backward
                  </Button>
                </div>

                {selectedInstance === instance.objectId && (
                  <div style={{ ...styles.controls, marginTop: 10 }}>
                    {[
                      ["x", "X"],
                      ["y", "Y"],
                      ["scale", "Scale"],
                      ["rotation", "Rotation"],
                    ].map(([key, label]) => (
                      <label key={key} style={styles.label}>
                        {label}
                        <input
                          style={styles.input}
                          type="number"
                          step={key === "scale" ? 0.1 : 1}
                          value={instance[key] ?? 0}
                          onChange={e => updateInstance(
                            instance.objectId,
                            { [key]: Number(e.target.value) }
                          )}
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </section>}

        {/* Export */}
        {activeTab === "config" && <section style={styles.section}>
          <h3>Export storyboard</h3>
          <div style={styles.controls}>
            <label style={styles.label}>
              Resolution
              <select
                value={exportScale}
                onChange={e => setExportScale(Number(e.target.value))}
                style={styles.input}
              >
                <option value={1}>1×</option>
                <option value={2}>2×</option>
                <option value={3}>3×</option>
                <option value={4}>4×</option>
              </select>
            </label>

            <Button active onClick={exportStoryboard}>
              Export complete storyboard PNG
            </Button>
            <Button onClick={copyPanel}>
              Copy active panel PNG
            </Button>
            <Button onClick={copyStoryboard}>
              Copy storyboard PNG
            </Button>
            <Button onClick={clearAndReset}>
              Clear storyboard & reset
            </Button>
          </div>
          {copyStatus && (
            <p role="status" aria-live="polite">
              {copyStatus}
            </p>
          )}
        </section>}
      </main>
    </>
  );
}
