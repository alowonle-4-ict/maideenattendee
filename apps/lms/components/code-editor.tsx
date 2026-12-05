"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { ReactCodeMirrorRef } from "@uiw/react-codemirror";

import { CODE_LANGUAGES, type CodeLanguage } from "@/lib/code-languages";

// Monaco (the editor inside VS Code) on computers; CodeMirror on phones and
// tablets, where Monaco's touch support is poor. Both load only in the browser.
const Monaco = dynamic(() => import("@monaco-editor/react").then((m) => m.default), {
  ssr: false,
  loading: () => <EditorLoading />,
});
const CodeMirror = dynamic(() => import("@uiw/react-codemirror").then((m) => m.default), {
  ssr: false,
  loading: () => <EditorLoading />,
});

function EditorLoading() {
  return <div className="flex h-full min-h-[240px] items-center justify-center text-sm text-slate-400">Loading editor…</div>;
}

async function codeMirrorLanguage(language: CodeLanguage) {
  switch (language) {
    case "python":
      return (await import("@codemirror/lang-python")).python();
    case "javascript":
      return (await import("@codemirror/lang-javascript")).javascript();
    case "java":
      return (await import("@codemirror/lang-java")).java();
    case "cpp":
    case "c":
      return (await import("@codemirror/lang-cpp")).cpp();
  }
}

/** Keys that are slow to reach on a phone keyboard. */
const MOBILE_KEYS = ["Tab", "{", "}", "(", ")", "[", "]", ";", ":", "=", "\"", "'", "<", ">", "+", "-", "*", "/", "_", "#"];

/** True on touch-first devices (phones, most tablets). */
function useTouchDevice() {
  const [touch, setTouch] = useState<boolean | null>(null);
  useEffect(() => {
    const query = window.matchMedia("(pointer: coarse)");
    setTouch(query.matches);
    const onChange = () => setTouch(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return touch;
}

export function CodeEditor({
  language,
  value,
  onChange,
  height = 320,
}: {
  language: CodeLanguage;
  value: string;
  onChange: (value: string) => void;
  height?: number;
}) {
  const touch = useTouchDevice();
  const cmRef = useRef<ReactCodeMirrorRef>(null);
  const [extensions, setExtensions] = useState<unknown[]>([]);

  useEffect(() => {
    if (!touch) return;
    let cancelled = false;
    void codeMirrorLanguage(language).then((ext) => {
      if (!cancelled) setExtensions([ext]);
    });
    return () => {
      cancelled = true;
    };
  }, [language, touch]);

  // Inserts a symbol at the cursor (mobile toolbar).
  const insert = (key: string) => {
    const view = cmRef.current?.view;
    if (!view) return;
    const text = key === "Tab" ? "    " : key;
    const { from, to } = view.state.selection.main;
    view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length } });
    view.focus();
  };

  return (
    <div className="overflow-hidden rounded-lg border border-slate-700 bg-[#1e1e1e]">
      {touch === null ? (
        <div style={{ height }}>
          <EditorLoading />
        </div>
      ) : touch ? (
        <>
          <CodeMirror
            ref={cmRef}
            value={value}
            height={`${height}px`}
            theme="dark"
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            extensions={extensions as any}
            basicSetup={{ lineNumbers: true, foldGutter: false, highlightActiveLine: true, autocompletion: true }}
            onChange={onChange}
            className="text-[15px]"
          />
          <div
            role="toolbar"
            aria-label="Code symbols"
            className="flex gap-1 overflow-x-auto border-t border-slate-700 bg-slate-900 p-1.5"
          >
            {MOBILE_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                // Keep focus (and the keyboard) in the editor.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insert(key)}
                className="min-w-[2.25rem] shrink-0 rounded bg-slate-700 px-2 py-1.5 font-mono text-sm text-white active:bg-slate-500"
              >
                {key === "Tab" ? "⇥" : key}
              </button>
            ))}
          </div>
        </>
      ) : (
        <Monaco
          height={height}
          language={CODE_LANGUAGES[language].monaco}
          theme="vs-dark"
          value={value}
          onChange={(v) => onChange(v ?? "")}
          options={{
            minimap: { enabled: false },
            fontSize: 14,
            scrollBeyondLastLine: false,
            automaticLayout: true,
            tabSize: 4,
            wordWrap: "on",
          }}
        />
      )}
    </div>
  );
}
