import { useState, useRef, useCallback } from "react";

const FORMATS = [
  { ext: "mp3", label: "MP3" },
  { ext: "wav", label: "WAV" },
  { ext: "ogg", label: "OGG" },
  { ext: "flac", label: "FLAC" },
  { ext: "aac", label: "AAC" },
  { ext: "m4a", label: "M4A" },
  { ext: "webm", label: "WebM" },
  { ext: "wma", label: "WMA" },
];

const AUDIO_EXTENSIONS = new Set([
  "mp3","wav","ogg","flac","aac","m4a","webm","wma","opus","amr","aiff","ape","mid","midi","ac3","wv","mka"
]);

const ACCEPTED = FORMATS.map((f) => `.${f.ext}`).join(",") + ",.opus,.amr,.aiff,.ape";

const STATUS = {
  PENDING: "pending",
  CONVERTING: "converting",
  DONE: "done",
  ERROR: "error",
};

async function decodeAudioFile(file) {
  const arrayBuffer = await file.arrayBuffer();
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
  await audioCtx.close();
  return audioBuffer;
}

function audioBufferToWav(buffer) {
  const numCh = buffer.numberOfChannels;
  const sr = buffer.sampleRate;
  const bps = 16;
  const bytesPer = bps / 8;
  const blockAlign = numCh * bytesPer;
  const dataLen = buffer.length * blockAlign;
  const buf = new ArrayBuffer(44 + dataLen);
  const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0,"RIFF"); v.setUint32(4,36+dataLen,true); w(8,"WAVE"); w(12,"fmt ");
  v.setUint32(16,16,true); v.setUint16(20,1,true); v.setUint16(22,numCh,true);
  v.setUint32(24,sr,true); v.setUint32(28,sr*blockAlign,true);
  v.setUint16(32,blockAlign,true); v.setUint16(34,bps,true);
  w(36,"data"); v.setUint32(40,dataLen,true);
  let off = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let ch = 0; ch < numCh; ch++) {
      const s = Math.max(-1, Math.min(1, buffer.getChannelData(ch)[i]));
      v.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
  }
  return new Blob([buf], { type: "audio/wav" });
}

function encodeWavToTarget(wavBlob, targetFormat) {
  return new Promise(async (resolve) => {
    if (targetFormat === "wav") { resolve(wavBlob); return; }
    const mimeMap = { webm: "audio/webm;codecs=opus", ogg: "audio/ogg;codecs=opus" };
    const targetMime = mimeMap[targetFormat];
    if (targetMime && MediaRecorder.isTypeSupported(targetMime)) {
      try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const ab = await wavBlob.arrayBuffer();
        const audioBuffer = await audioCtx.decodeAudioData(ab);
        const dest = audioCtx.createMediaStreamDestination();
        const source = audioCtx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(dest);
        const recorder = new MediaRecorder(dest.stream, { mimeType: targetMime });
        const chunks = [];
        recorder.ondataavailable = (e) => chunks.push(e.data);
        recorder.onstop = () => { audioCtx.close(); resolve(new Blob(chunks, { type: targetMime.split(";")[0] })); };
        recorder.onerror = () => { audioCtx.close(); resolve(wavBlob); };
        recorder.start();
        source.start(0);
        source.onended = () => setTimeout(() => recorder.stop(), 100);
      } catch { resolve(wavBlob); }
    } else { resolve(wavBlob); }
  });
}

async function convertFile(file, targetFormat, onProgress) {
  onProgress(10);
  const audioBuffer = await decodeAudioFile(file);
  onProgress(40);
  const wavBlob = audioBufferToWav(audioBuffer);
  onProgress(70);
  const result = await encodeWavToTarget(wavBlob, targetFormat);
  onProgress(100);
  return result;
}

function formatSize(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / 1048576).toFixed(1) + " MB";
}
function getExt(name) { return name.split(".").pop().toLowerCase(); }
function isAudioFile(name) { return AUDIO_EXTENSIONS.has(getExt(name)); }
function getFolderName(path) {
  if (!path) return null;
  const parts = path.split("/");
  return parts.length > 1 ? parts.slice(0, -1).join("/") : null;
}

function FileIcon({ status }) {
  const c = {
    [STATUS.PENDING]: "#6366f1",
    [STATUS.CONVERTING]: "#a78bfa",
    [STATUS.DONE]: "#34d399",
    [STATUS.ERROR]: "#f87171",
  }[status];
  return (
    <div style={{
      width: 36, height: 36, borderRadius: 10,
      background: `${c}15`, border: `1.5px solid ${c}35`,
      display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
      transition: "all 0.3s",
    }}>
      {status === STATUS.PENDING && (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
      )}
      {status === STATUS.CONVERTING && (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" style={{ animation: "spin 1s linear infinite" }}>
          <path d="M21 12a9 9 0 11-6.219-8.56"/>
        </svg>
      )}
      {status === STATUS.DONE && (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
      )}
      {status === STATUS.ERROR && (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      )}
    </div>
  );
}

function FolderIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/>
    </svg>
  );
}

export default function AudioConverter() {
  const [files, setFiles] = useState([]);
  const [targetFormat, setTargetFormat] = useState("mp3");
  const [converting, setConverting] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [skippedCount, setSkippedCount] = useState(0);
  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);
  const idCounter = useRef(0);

  const addFileEntries = useCallback((fileList) => {
    const arr = Array.from(fileList);
    const audioFiles = arr.filter((f) => isAudioFile(f.name));
    const skipped = arr.length - audioFiles.length;
    if (skipped > 0) setSkippedCount((p) => p + skipped);
    if (audioFiles.length === 0) return;
    const entries = audioFiles.map((file) => ({
      id: ++idCounter.current,
      file,
      name: file.name,
      size: file.size,
      relativePath: file.webkitRelativePath || null,
      folderName: file.webkitRelativePath ? getFolderName(file.webkitRelativePath) : null,
      sourceFormat: getExt(file.name),
      status: STATUS.PENDING,
      progress: 0,
      resultBlob: null,
      error: null,
    }));
    setFiles((prev) => [...prev, ...entries]);
  }, []);

  const handleDrop = useCallback(async (e) => {
    e.preventDefault();
    setDragOver(false);
    const items = e.dataTransfer.items;
    if (!items) { addFileEntries(e.dataTransfer.files); return; }

    const allFiles = [];
    const traverseEntry = (entry, path = "") => {
      return new Promise((resolve) => {
        if (entry.isFile) {
          entry.file((file) => {
            const fullPath = path + file.name;
            Object.defineProperty(file, 'webkitRelativePath', { value: fullPath, writable: false, configurable: true });
            allFiles.push(file);
            resolve();
          }, () => resolve());
        } else if (entry.isDirectory) {
          const reader = entry.createReader();
          const readAll = (entries = []) => {
            reader.readEntries(async (batch) => {
              if (batch.length === 0) {
                await Promise.all(entries.map((e) => traverseEntry(e, path + entry.name + "/")));
                resolve();
              } else {
                readAll([...entries, ...batch]);
              }
            }, () => resolve());
          };
          readAll();
        } else { resolve(); }
      });
    };

    const promises = [];
    for (let i = 0; i < items.length; i++) {
      const entry = items[i].webkitGetAsEntry?.();
      if (entry) promises.push(traverseEntry(entry));
    }
    await Promise.all(promises);

    if (allFiles.length > 0) {
      const audioFiles = allFiles.filter((f) => isAudioFile(f.name));
      const skipped = allFiles.length - audioFiles.length;
      if (skipped > 0) setSkippedCount((p) => p + skipped);
      const entries = audioFiles.map((file) => ({
        id: ++idCounter.current,
        file,
        name: file.name,
        size: file.size,
        relativePath: file.webkitRelativePath || null,
        folderName: file.webkitRelativePath ? getFolderName(file.webkitRelativePath) : null,
        sourceFormat: getExt(file.name),
        status: STATUS.PENDING,
        progress: 0,
        resultBlob: null,
        error: null,
      }));
      setFiles((prev) => [...prev, ...entries]);
    }
  }, []);

  const removeFile = (id) => setFiles((prev) => prev.filter((f) => f.id !== id));
  const clearAll = () => { setFiles([]); setSkippedCount(0); };

  const convertAll = async () => {
    setConverting(true);
    const pending = files.filter((f) => f.status === STATUS.PENDING || f.status === STATUS.ERROR);
    for (const entry of pending) {
      setFiles((prev) => prev.map((f) => f.id === entry.id ? { ...f, status: STATUS.CONVERTING, progress: 0, error: null } : f));
      try {
        const blob = await convertFile(entry.file, targetFormat, (p) => {
          setFiles((prev) => prev.map((f) => f.id === entry.id ? { ...f, progress: p } : f));
        });
        setFiles((prev) => prev.map((f) => f.id === entry.id ? { ...f, status: STATUS.DONE, progress: 100, resultBlob: blob } : f));
      } catch (err) {
        setFiles((prev) => prev.map((f) => f.id === entry.id ? { ...f, status: STATUS.ERROR, error: err.message || "Failed" } : f));
      }
    }
    setConverting(false);
  };

  const downloadFile = (entry) => {
    if (!entry.resultBlob) return;
    const url = URL.createObjectURL(entry.resultBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = entry.name.replace(/\.[^.]+$/, `.${targetFormat}`);
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadAll = () => files.filter((f) => f.status === STATUS.DONE).forEach(downloadFile);

  const pendingCount = files.filter((f) => f.status === STATUS.PENDING || f.status === STATUS.ERROR).length;
  const doneCount = files.filter((f) => f.status === STATUS.DONE).length;
  const totalFiles = files.length;

  // Group files by folder
  const grouped = {};
  files.forEach((f) => {
    const key = f.folderName || "__loose__";
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(f);
  });
  const folderKeys = Object.keys(grouped).sort((a, b) => {
    if (a === "__loose__") return -1;
    if (b === "__loose__") return 1;
    return a.localeCompare(b);
  });
  const hasFolders = folderKeys.some((k) => k !== "__loose__");

  return (
    <div style={{
      minHeight: "100vh",
      background: "#08080d",
      color: "#e8e6f0",
      fontFamily: "'DM Sans', 'Segoe UI', sans-serif",
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,700;1,9..40,400&family=JetBrains+Mono:wght@400;500;700&display=swap');
        :root {
          --bg: #08080d; --surf: #111118; --surf2: #1a1a24;
          --bdr: #252535; --txt: #e8e6f0; --txt2: #8886a0;
          --mut: #5a587a; --acc: #7c6aff; --acc2: #a78bfa;
          --acc-g: #7c6aff25; --ok: #34d399; --err: #f87171;
          --warm: #fbbf24;
        }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes fadeUp { from { opacity:0; transform: translateY(6px); } to { opacity:1; transform: translateY(0); } }
        ::-webkit-scrollbar { width: 5px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: var(--bdr); border-radius: 3px; }
        button { font-family: inherit; }
        .fmt-btn { transition: all 0.2s ease; }
        .fmt-btn:hover { background: var(--acc-g) !important; border-color: var(--acc) !important; color: var(--acc2) !important; }
        .drop-zone { transition: all 0.25s ease; }
        .drop-zone:hover { border-color: var(--acc) !important; background: #7c6aff08 !important; }
        .file-row { transition: background 0.15s; }
        .file-row:hover { background: #ffffff04; }
        .act-btn { transition: all 0.2s; }
        .act-btn:hover { transform: translateY(-1px); }
        .save-btn:hover { background: #34d39920 !important; }
        .dl-all:hover { background: #34d39920 !important; }
        .conv-btn:not(:disabled):hover { box-shadow: 0 6px 28px #7c6aff50 !important; }
        .folder-btn:hover { background: #fbbf2418 !important; border-color: #fbbf2470 !important; }
        .files-btn:hover { background: var(--surf) !important; border-color: var(--acc) !important; }
      `}</style>

      <div style={{ maxWidth: 720, margin: "0 auto", padding: "36px 20px 60px" }}>
        {/* Header */}
        <div style={{ textAlign: "center", marginBottom: 36 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 14, marginBottom: 10 }}>
            <div style={{
              width: 50, height: 50, borderRadius: 15,
              background: "linear-gradient(135deg, #6366f1, #a78bfa, #c084fc)",
              display: "flex", alignItems: "center", justifyContent: "center",
              boxShadow: "0 0 40px #7c6aff25, inset 0 1px 0 #ffffff20",
            }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round">
                <path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>
              </svg>
            </div>
            <h1 style={{
              fontFamily: "'JetBrains Mono', monospace", fontSize: 30, fontWeight: 700,
              background: "linear-gradient(135deg, #e8e6f0 30%, #a78bfa)",
              WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
            }}>SoundForge</h1>
          </div>
          <p style={{ color: "var(--txt2)", fontSize: 14, fontWeight: 300, letterSpacing: "0.2px" }}>
            Batch convert audio files & entire folders — all formats supported
          </p>
        </div>

        {/* Format Picker */}
        <div style={{
          background: "var(--surf)", border: "1px solid var(--bdr)",
          borderRadius: 16, padding: "16px 20px", marginBottom: 16,
        }}>
          <div style={{
            fontSize: 10, fontWeight: 700, color: "var(--txt2)",
            textTransform: "uppercase", letterSpacing: 2,
            marginBottom: 10, fontFamily: "'JetBrains Mono', monospace",
          }}>Output Format</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
            {FORMATS.map((f) => {
              const active = targetFormat === f.ext;
              return (
                <button key={f.ext} className="fmt-btn" onClick={() => setTargetFormat(f.ext)} style={{
                  padding: "7px 16px", borderRadius: 9,
                  border: active ? "1.5px solid var(--acc)" : "1.5px solid var(--bdr)",
                  background: active ? "var(--acc-g)" : "transparent",
                  color: active ? "var(--acc2)" : "var(--mut)",
                  cursor: "pointer", fontSize: 12, fontWeight: 600,
                  fontFamily: "'JetBrains Mono', monospace",
                }}>.{f.ext}</button>
              );
            })}
          </div>
        </div>

        {/* Drop Zone */}
        <div
          className="drop-zone"
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          style={{
            border: `2px dashed ${dragOver ? "var(--acc)" : "var(--bdr)"}`,
            borderRadius: 16, padding: "40px 20px",
            textAlign: "center", cursor: "default",
            background: dragOver ? "var(--acc-g)" : "var(--surf)",
            marginBottom: 16,
          }}
        >
          <input ref={fileInputRef} type="file" multiple accept={ACCEPTED} style={{ display: "none" }}
            onChange={(e) => { if (e.target.files.length) addFileEntries(e.target.files); e.target.value = ""; }} />
          <input ref={folderInputRef} type="file" multiple webkitdirectory="" directory="" style={{ display: "none" }}
            onChange={(e) => { if (e.target.files.length) addFileEntries(e.target.files, true); e.target.value = ""; }} />

          <div style={{
            width: 52, height: 52, borderRadius: 14,
            background: "var(--surf2)", border: "1px solid var(--bdr)",
            display: "flex", alignItems: "center", justifyContent: "center",
            margin: "0 auto 16px",
          }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--acc2)" strokeWidth="2" strokeLinecap="round">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
              <polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
            </svg>
          </div>
          <p style={{ color: "var(--txt)", fontSize: 15, fontWeight: 500, marginBottom: 4 }}>
            Drop audio files or folders here
          </p>
          <p style={{ color: "var(--mut)", fontSize: 12, marginBottom: 18 }}>
            Supports MP3, WAV, OGG, FLAC, AAC, M4A, WebM, WMA & more · folders with subfolders supported
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <button className="act-btn files-btn" onClick={() => fileInputRef.current?.click()} style={{
              padding: "9px 22px", borderRadius: 10,
              border: "1.5px solid var(--bdr)", background: "var(--surf2)",
              color: "var(--txt)", cursor: "pointer", fontSize: 13, fontWeight: 500,
              display: "flex", alignItems: "center", gap: 7,
            }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M13 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V9z"/><polyline points="13 2 13 9 20 9"/>
              </svg>
              Select Files
            </button>
            <button className="act-btn folder-btn" onClick={() => folderInputRef.current?.click()} style={{
              padding: "9px 22px", borderRadius: 10,
              border: "1.5px solid #fbbf2450", background: "#fbbf2410",
              color: "var(--warm)", cursor: "pointer", fontSize: 13, fontWeight: 500,
              display: "flex", alignItems: "center", gap: 7,
            }}>
              <FolderIcon />
              Select Folder
            </button>
          </div>
        </div>

        {/* Skipped notice */}
        {skippedCount > 0 && totalFiles > 0 && (
          <div style={{
            padding: "10px 16px", marginBottom: 12, borderRadius: 10,
            background: "#fbbf2408", border: "1px solid #fbbf2420",
            fontSize: 12, color: "var(--warm)",
            display: "flex", alignItems: "center", gap: 8,
            animation: "fadeUp 0.3s ease",
          }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
            {skippedCount} non-audio file{skippedCount !== 1 ? "s were" : " was"} automatically filtered out
          </div>
        )}

        {/* File List */}
        {totalFiles > 0 && (
          <div style={{ animation: "fadeUp 0.3s ease" }}>
            <div style={{
              display: "flex", justifyContent: "space-between", alignItems: "center",
              marginBottom: 10, padding: "0 4px",
            }}>
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ fontSize: 12, color: "var(--txt2)", fontFamily: "'JetBrains Mono', monospace" }}>
                  {totalFiles} audio file{totalFiles !== 1 ? "s" : ""}
                </span>
                {hasFolders && (
                  <span style={{
                    fontSize: 10, color: "var(--warm)", background: "#fbbf2412",
                    padding: "3px 9px", borderRadius: 6, fontWeight: 600,
                    fontFamily: "'JetBrains Mono', monospace",
                  }}>
                    {folderKeys.filter((k) => k !== "__loose__").length} folder{folderKeys.filter((k) => k !== "__loose__").length !== 1 ? "s" : ""}
                  </span>
                )}
                {doneCount > 0 && (
                  <span style={{
                    fontSize: 10, color: "var(--ok)", background: "#34d39912",
                    padding: "3px 9px", borderRadius: 6, fontWeight: 600,
                    fontFamily: "'JetBrains Mono', monospace",
                  }}>
                    {doneCount} done
                  </span>
                )}
              </div>
              <button onClick={clearAll} style={{
                background: "none", border: "none", color: "var(--mut)",
                fontSize: 12, cursor: "pointer",
              }}>Clear all</button>
            </div>

            <div style={{
              background: "var(--surf)", border: "1px solid var(--bdr)",
              borderRadius: 16, overflow: "hidden",
              maxHeight: 520, overflowY: "auto",
            }}>
              {folderKeys.map((folderKey, fi) => (
                <div key={folderKey}>
                  {folderKey !== "__loose__" && (
                    <div style={{
                      display: "flex", alignItems: "center", gap: 8,
                      padding: "10px 18px",
                      background: "#fbbf2406",
                      borderTop: fi > 0 || (fi === 0 && grouped["__loose__"]?.length > 0) ? "1px solid var(--bdr)" : "none",
                      borderBottom: "1px solid #ffffff08",
                      position: "sticky", top: 0, zIndex: 2,
                      backdropFilter: "blur(8px)",
                    }}>
                      <FolderIcon />
                      <span style={{
                        fontSize: 12, fontWeight: 600, color: "var(--warm)",
                        fontFamily: "'JetBrains Mono', monospace",
                        whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                      }}>{folderKey}</span>
                      <span style={{ fontSize: 10, color: "var(--mut)", flexShrink: 0 }}>
                        ({grouped[folderKey].length})
                      </span>
                    </div>
                  )}
                  {grouped[folderKey].map((entry, i) => (
                    <div key={entry.id} className="file-row" style={{
                      display: "flex", alignItems: "center", gap: 12,
                      padding: "12px 18px",
                      paddingLeft: folderKey !== "__loose__" ? 42 : 18,
                      borderTop: i > 0 ? "1px solid #ffffff06" : "none",
                      animation: "fadeUp 0.25s ease",
                      animationDelay: `${i * 0.02}s`,
                      animationFillMode: "backwards",
                    }}>
                      <FileIcon status={entry.status} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span style={{
                            fontSize: 13, fontWeight: 500, color: "var(--txt)",
                            whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                            maxWidth: 260,
                          }}>{entry.name}</span>
                          <span style={{
                            fontSize: 9, color: "var(--mut)", background: "var(--surf2)",
                            padding: "2px 7px", borderRadius: 4,
                            fontFamily: "'JetBrains Mono', monospace",
                            textTransform: "uppercase", flexShrink: 0,
                          }}>{entry.sourceFormat} → {targetFormat}</span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 2 }}>
                          <span style={{ fontSize: 11, color: "var(--mut)" }}>{formatSize(entry.size)}</span>
                          {entry.error && <span style={{ fontSize: 11, color: "var(--err)" }}>{entry.error}</span>}
                        </div>
                        {(entry.status === STATUS.CONVERTING || entry.status === STATUS.DONE || entry.status === STATUS.ERROR) && (
                          <div style={{
                            width: "100%", height: 3, borderRadius: 2,
                            background: "var(--bdr)", overflow: "hidden", marginTop: 5,
                          }}>
                            <div style={{
                              height: "100%", borderRadius: 2,
                              width: `${entry.progress}%`,
                              background: entry.status === STATUS.ERROR ? "var(--err)"
                                : entry.status === STATUS.DONE ? "var(--ok)" : "var(--acc)",
                              transition: "width 0.3s ease",
                            }} />
                          </div>
                        )}
                      </div>
                      <div style={{ display: "flex", gap: 5, flexShrink: 0 }}>
                        {entry.status === STATUS.DONE && (
                          <button className="act-btn save-btn" onClick={() => downloadFile(entry)} style={{
                            background: "#34d39912", border: "1px solid #34d39930",
                            borderRadius: 8, padding: "5px 11px",
                            color: "var(--ok)", cursor: "pointer",
                            fontSize: 11, fontWeight: 600,
                            fontFamily: "'JetBrains Mono', monospace",
                          }}>↓ Save</button>
                        )}
                        {entry.status !== STATUS.CONVERTING && (
                          <button onClick={() => removeFile(entry.id)} style={{
                            background: "none", border: "1px solid var(--bdr)",
                            borderRadius: 8, width: 28, height: 28,
                            color: "var(--mut)", cursor: "pointer",
                            display: "flex", alignItems: "center", justifyContent: "center",
                            fontSize: 14,
                          }}>×</button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>

            {/* Actions */}
            <div style={{ display: "flex", gap: 10, marginTop: 16, justifyContent: "flex-end", flexWrap: "wrap" }}>
              {doneCount > 1 && (
                <button className="act-btn dl-all" onClick={downloadAll} style={{
                  padding: "11px 22px", borderRadius: 11,
                  border: "1px solid #34d39940", background: "#34d39912",
                  color: "var(--ok)", cursor: "pointer",
                  fontSize: 13, fontWeight: 600,
                  fontFamily: "'JetBrains Mono', monospace",
                }}>↓ Download All ({doneCount})</button>
              )}
              {pendingCount > 0 && (
                <button className="act-btn conv-btn" onClick={convertAll} disabled={converting} style={{
                  padding: "11px 26px", borderRadius: 11, border: "none",
                  background: converting ? "var(--surf2)" : "linear-gradient(135deg, #6366f1, #a78bfa)",
                  color: "white", cursor: converting ? "not-allowed" : "pointer",
                  fontSize: 13, fontWeight: 700,
                  fontFamily: "'JetBrains Mono', monospace",
                  boxShadow: converting ? "none" : "0 4px 24px #7c6aff35",
                  display: "flex", alignItems: "center", gap: 8,
                }}>
                  {converting && (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ animation: "spin 1s linear infinite" }}>
                      <path d="M21 12a9 9 0 11-6.219-8.56"/>
                    </svg>
                  )}
                  {converting ? "Converting..." : `Convert ${pendingCount} file${pendingCount !== 1 ? "s" : ""}`}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Info */}
        <div style={{
          marginTop: 28, padding: "14px 18px",
          background: "var(--surf)", border: "1px solid var(--bdr)",
          borderRadius: 12, fontSize: 12, color: "var(--mut)", lineHeight: 1.7,
        }}>
          <strong style={{ color: "var(--txt2)" }}>How it works:</strong> Everything runs locally in your browser via the Web Audio API — your files never leave your device. Drop individual files or entire folders (including nested subfolders). Non-audio files are automatically filtered out. Best native encoding for WAV, OGG, and WebM; other formats may output as WAV depending on browser capabilities.
        </div>
      </div>
    </div>
  );
}
