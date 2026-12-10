/**
 * An answer without the markdown signs that would show up as clutter when pasted:
 * bold marks, heading marks and code fences. Lists and tables stay readable as they are.
 */
export const toPlainText = (markdown: string) =>
  markdown
    // code is copied exactly, without the lines around it
    .split(/^```.*$\n?/m)
    .map((part, i) =>
      i % 2
        ? part
        : part
            .replace(/^#{1,6}[ \t]+/gm, '')
            .replace(/\*\*([^*\n]+)\*\*/g, '$1')
            .replace(/`([^`\n]+)`/g, '$1')
    )
    .join('')
    .trim()
