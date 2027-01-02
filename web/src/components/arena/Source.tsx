import { useEffect, useRef, useState } from 'react';
import Monaco, { loader, type BeforeMount } from '@monaco-editor/react';
import { Keyboard } from 'lucide-react';
import s from './Arena.module.css';

export type Lang = 'python' | 'cpp';
export const languages = { python: 'Python 3', cpp: 'C++' };

const configure: BeforeMount = (monaco) => {
  monaco.editor.defineTheme('arena', {
    base: 'vs-dark',
    inherit: false,
    colors: {
      'editor.background': '#131315',
      'editor.foreground': '#EEEEEF',
      'editor.lineHighlightBackground': '#1B1B1D',
      'editorBracketHighlight.foreground1': '#D6D6DB',
      'editorBracketHighlight.foreground2': '#B4B4BA',
      'editorBracketHighlight.foreground3': '#FCB791',
      'editorBracketHighlight.foreground4': '#D6D6DB',
      'editorBracketHighlight.foreground5': '#B4B4BA',
      'editorBracketHighlight.foreground6': '#FCB791',
      'editorCursor.foreground': '#FF651F',
      'editor.selectionBackground': '#603722',
      'editorLineNumber.foreground': '#808084',
      'editorLineNumber.activeForeground': '#FF884D',
      'editorIndentGuide.background1': '#28282A',
      'editorIndentGuide.activeBackground1': '#454548',
    },
    rules: [
      { token: '', foreground: 'EEEEEF' },
      { token: 'comment', foreground: '97979E', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'FF8446' },
      { token: 'number', foreground: 'FFC19C' },
      { token: 'string', foreground: 'F7CDB3' },
      { token: 'type', foreground: 'FF955E' },
      { token: 'identifier', foreground: 'EEEEEF' },
      { token: 'delimiter', foreground: 'BCBCC0' },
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
            fontFamily: '"JetBrains Mono Variable", Consolas, monospace',
            folding: false,
            bracketPairColorization: { enabled: true, independentColorPoolPerBracketType: false },
            fontSize: 15,
            lineHeight: 26,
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
