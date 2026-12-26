import { useEffect, useRef, useState } from 'react';
import Monaco, { loader, type BeforeMount } from '@monaco-editor/react';
import { Keyboard } from 'lucide-react';
import s from './Arena.module.css';

export type Lang = 'python' | 'cpp';
export const languages = { python: 'Python 3', cpp: 'C++' };

const configure: BeforeMount = (monaco) => {
  monaco.editor.defineTheme('arena', {
    base: 'vs-dark',
    inherit: true,
    colors: {
      'editor.background': '#101216',
      'editor.foreground': '#EBEFF4',
      'editor.lineHighlightBackground': '#181D24',
      'editorCursor.foreground': '#57E4EA',
      'editor.selectionBackground': '#2D414F',
      'editorLineNumber.foreground': '#808998',
      'editorLineNumber.activeForeground': '#CDD7E8',
      'editorIndentGuide.background1': '#232731',
      'editorIndentGuide.activeBackground1': '#465260',
    },
    rules: [
      { token: 'comment', foreground: '8B98A9', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'ADA3FC' },
      { token: 'number', foreground: 'FFB475' },
      { token: 'string', foreground: '75E5BB' },
      { token: 'type', foreground: '57E4EA' },
    ],
  });
};

type SourceProps = {
  value: string;
  onChange: (text: string) => void;
  language: Lang;
  readOnly: boolean;
  run: () => void;
  submit: () => void;
};

export default function Source({ value, onChange, language, readOnly, run, submit }: SourceProps) {
  const [mode, setMode] = useState<'loading' | 'monaco' | 'plain'>('loading');
  const commands = useRef({ run, submit });

  useEffect(() => {
    commands.current = { run, submit };
  }, [run, submit]);

  useEffect(() => {
    let cancelled = false;
    loader.config({ paths: { vs: window.location.origin + '/vs' } });
    loader.init().then(
      () => {
        if (!cancelled) setMode('monaco');
      },
      () => {
        if (!cancelled) setMode('plain');
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className={s.source}>
      {mode === 'monaco' ? (
        <Monaco
          theme="arena"
          language={language}
          value={value}
          onChange={(text) => onChange(text ?? '')}
          beforeMount={configure}
          onMount={(editor, monaco) => {
            const shortcut = monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter;
            editor.addCommand(shortcut, () => commands.current.run());
            editor.addCommand(shortcut | monaco.KeyMod.Shift, () => commands.current.submit());
          }}
          options={{
            readOnly,
            ariaLabel: languages[language] + ' solution editor',
            automaticLayout: true,
            minimap: { enabled: false },
            fontFamily: 'var(--font-mono), Consolas, monospace',
            fontSize: 14,
            lineHeight: 23,
            fontLigatures: false,
            padding: { top: 16, bottom: 12 },
            tabSize: 4,
            insertSpaces: true,
            lineNumbersMinChars: 3,
            scrollBeyondLastLine: false,
            overviewRulerLanes: 0,
            renderWhitespace: 'selection',
            wordWrap: 'off',
            scrollbar: { verticalScrollbarSize: 9, horizontalScrollbarSize: 9 },
            accessibilitySupport: 'auto',
            mouseWheelZoom: true,
            stickyScroll: { enabled: false },
          }}
        />
      ) : (
        <>
          <textarea
            className={s.plain}
            value={value}
            readOnly={readOnly}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            aria-label={languages[language] + ' solution editor'}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
              event.preventDefault();
              if (event.shiftKey) submit();
              else run();
            }}
          />
          <span className={s.fallback} role="status">
            <Keyboard size={14} />{' '}
            {mode === 'loading' ? 'Starting Monaco…' : 'Plain text editor · Monaco unavailable'}
          </span>
        </>
      )}
    </div>
  );
}
