const { readFileSync } = require('node:fs');
const { join } = require('node:path');

// Scan the page without its built CSS, or old classes would keep themselves alive.
const html = readFileSync(join(__dirname, '../index.html'), 'utf8').replace(/<style id="app-css">[^]*?<\/style>/, '');

module.exports = {
  content: [{ raw: html, extension: 'html' }],
  theme: {
    extend: {
      fontFamily: {
        // Atkinson Hyperlegible is drawn so 0/O, 1/l and 8/B cannot be confused: the job here is spotting misread digits.
        sans: ['"Atkinson Hyperlegible Next"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"Atkinson Hyperlegible Mono"', 'ui-monospace', 'Consolas', 'monospace'],
      },
      // Colours are named by role, so a contrast fix is one line here.
      colors: {
        wait: '#ffcb1f',     // top band: nothing decided yet
        good: '#0f6b3c',     // top band and ticks: adds up
        bad: '#be1e16',      // top band and pencil marks: does not add up
        ink: '#16181a',      // text, main buttons
        soft: '#565d63',     // secondary text: at least 4.5:1 on desk
        rule: '#858b90',     // field and button edges: at least 3:1 on white
        line: '#d9dcde',     // decorative dividers
        desk: '#eceeef',     // page behind the bill
      },
    },
  },
};
