import { useEffect, useMemo, useState } from "react";
import { BookOpen, Search } from "lucide-react";
import "./glossary-view.css";

type Block =
  | { type: "h2"; text: string; id: string }
  | { type: "h3"; text: string; id: string }
  | { type: "p"; text: string }
  | { type: "li"; text: string }
  | { type: "code"; text: string }
  | { type: "table"; headers: string[]; rows: string[][] };

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function parseInline(text: string): string {
  return text
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
}

function parseMarkdown(md: string): Block[] {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    if (line.startsWith("```")) {
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith("```")) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push({ type: "code", text: code.join("\n") });
      continue;
    }
    if (line.startsWith("|")) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].startsWith("|")) {
        tableLines.push(lines[i]);
        i += 1;
      }
      const parsed = tableLines
        .filter((row) => !/^\|\s*-/.test(row))
        .map((row) =>
          row
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map((cell) => cell.trim()),
        );
      if (parsed.length) {
        blocks.push({
          type: "table",
          headers: parsed[0],
          rows: parsed.slice(1),
        });
      }
      continue;
    }
    if (line.startsWith("## ")) {
      const text = line.slice(3).trim();
      blocks.push({ type: "h2", text, id: slugify(text) });
      i += 1;
      continue;
    }
    if (line.startsWith("### ")) {
      const text = line.slice(4).trim();
      blocks.push({ type: "h3", text, id: slugify(text) });
      i += 1;
      continue;
    }
    if (line.startsWith("# ")) {
      i += 1;
      continue;
    }
    if (/^[-*] /.test(line)) {
      blocks.push({ type: "li", text: line.replace(/^[-*] /, "").trim() });
      i += 1;
      continue;
    }
    const para: string[] = [line];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].startsWith("#") &&
      !lines[i].startsWith("|") &&
      !lines[i].startsWith("```") &&
      !/^[-*] /.test(lines[i])
    ) {
      para.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: "p", text: para.join(" ").trim() });
  }
  return blocks;
}

function blockMatches(block: Block, query: string) {
  if (!query) return true;
  const q = query.toLowerCase();
  if (block.type === "table") {
    return (
      block.headers.some((h) => h.toLowerCase().includes(q)) ||
      block.rows.some((row) => row.some((cell) => cell.toLowerCase().includes(q)))
    );
  }
  return block.text.toLowerCase().includes(q);
}

export function GlossaryView() {
  const [markdown, setMarkdown] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/glosario.md", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.text();
      })
      .then((text) => {
        setMarkdown(text);
        setError("");
      })
      .catch((cause) => {
        if ((cause as Error).name === "AbortError") return;
        setError(
          cause instanceof Error
            ? cause.message
            : "No se pudo cargar el glosario",
        );
      });
    return () => controller.abort();
  }, []);

  const blocks = useMemo(() => parseMarkdown(markdown), [markdown]);
  const toc = useMemo(
    () => blocks.filter((b): b is Extract<Block, { type: "h2" }> => b.type === "h2"),
    [blocks],
  );
  const visible = useMemo(() => {
    if (!query.trim()) return blocks;
    const q = query.trim().toLowerCase();
    const keep = new Set<number>();
    blocks.forEach((block, index) => {
      if (!blockMatches(block, q)) return;
      keep.add(index);
      for (let j = index - 1; j >= 0; j -= 1) {
        keep.add(j);
        if (blocks[j].type === "h2" || blocks[j].type === "h3") break;
      }
      for (let j = index + 1; j < blocks.length; j += 1) {
        if (blocks[j].type === "h2") break;
        keep.add(j);
      }
    });
    return blocks.filter((_, index) => keep.has(index));
  }, [blocks, query]);

  return (
    <div className="glossary-layout">
      <section className="panel glossary-intro">
        <div className="glossary-intro-head">
          <BookOpen size={18} />
          <div>
            <h2>Ayuda · Glosario de métricas</h2>
            <p>
              Referencia para quien consulta el panel: cómo se calcula cada cifra,
              qué es simulación y qué es dato operativo. Sin OpenAI en la app.
            </p>
          </div>
        </div>
        <label className="glossary-search">
          <Search size={16} />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar: 6,80 · extras · comisión · delivery · fijos…"
          />
        </label>
      </section>

      {error ? (
        <p className="form-error">No se pudo cargar el glosario: {error}</p>
      ) : !markdown ? (
        <p>Cargando glosario…</p>
      ) : (
        <div className="glossary-body">
          <aside className="glossary-toc panel">
            <h3>Índice</h3>
            <nav>
              {toc.map((item) => (
                <a key={item.id} href={`#${item.id}`}>
                  {item.text}
                </a>
              ))}
            </nav>
          </aside>
          <article className="glossary-content panel">
            {visible.map((block, index) => {
              if (block.type === "h2") {
                return (
                  <h2 key={`${block.id}-${index}`} id={block.id}>
                    {block.text}
                  </h2>
                );
              }
              if (block.type === "h3") {
                return (
                  <h3 key={`${block.id}-${index}`} id={block.id}>
                    {block.text}
                  </h3>
                );
              }
              if (block.type === "li") {
                return (
                  <li
                    key={index}
                    className="glossary-li"
                    dangerouslySetInnerHTML={{ __html: parseInline(block.text) }}
                  />
                );
              }
              if (block.type === "code") {
                return (
                  <pre key={index} className="glossary-code">
                    <code>{block.text}</code>
                  </pre>
                );
              }
              if (block.type === "table") {
                return (
                  <div key={index} className="tablewrap glossary-table">
                    <table>
                      <thead>
                        <tr>
                          {block.headers.map((header) => (
                            <th key={header}>{header}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {block.rows.map((row, rowIndex) => (
                          <tr key={rowIndex}>
                            {row.map((cell, cellIndex) => (
                              <td
                                key={cellIndex}
                                dangerouslySetInnerHTML={{
                                  __html: parseInline(cell),
                                }}
                              />
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              }
              return (
                <p
                  key={index}
                  dangerouslySetInnerHTML={{ __html: parseInline(block.text) }}
                />
              );
            })}
            {!visible.length ? (
              <p className="muted">Ningún apartado coincide con la búsqueda.</p>
            ) : null}
          </article>
        </div>
      )}
    </div>
  );
}
