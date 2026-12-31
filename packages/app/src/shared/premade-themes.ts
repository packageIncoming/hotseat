import type { Theme } from './theme.ts'

// The palettes of the originals. Where one of their colors was too faint to read in this app, it is
// moved toward white or black, just far enough.
export const PREMADE: { id: string; theme: Theme }[] = [
  // Chops, dark.
  {
    id: 'graphite',
    theme: {
      name: 'Graphite',
      mode: 'dark',
      colors: {
        background: '#21201e', panel: '#2f2e2b', text: '#f0eeea', quiet: '#bcb8b1', selected: '#f6d615', onSelected: '#21201e', button: '#f0eeea',
        pass: '#4cb873', fail: '#f06a5e', warning: '#f0a04b',
        codeBackground: '#262523', keyword: '#f6d615', string: '#6fcf92', number: '#f5b66e', function: '#8db9f2', type: '#8db9f2', comment: '#a19d96',
      },
    },
  },
  // Chops, light.
  {
    id: 'paper',
    theme: {
      name: 'Paper',
      mode: 'light',
      colors: {
        background: '#f4f5f1', panel: '#e8eae3', text: '#24272a', quiet: '#565c61', selected: '#f6d615', onSelected: '#24272a', button: '#24272a',
        pass: '#23854a', fail: '#c93a30', warning: '#bf7226',
        codeBackground: '#ffffff', keyword: '#7a5a00', string: '#1c6e3d', number: '#8a4f00', function: '#2f6fb5', type: '#2f6fb5', comment: '#676d72',
      },
    },
  },
  // Visual Studio Code, Light Modern. MIT, Microsoft Corporation.
  {
    id: 'light',
    theme: {
      name: 'Light',
      mode: 'light',
      colors: {
        background: '#ffffff', panel: '#f8f8f8', text: '#3b3b3b', quiet: '#616161', selected: '#005fb8', onSelected: '#ffffff', button: '#005fb8',
        pass: '#388a34', fail: '#e51400', warning: '#bb8503',
        codeBackground: '#ffffff', keyword: '#0000ff', string: '#a31515', number: '#087e53', function: '#795e26', type: '#247790', comment: '#008000',
      },
    },
  },
  // Visual Studio Code, Dark Modern. MIT, Microsoft Corporation.
  {
    id: 'dark',
    theme: {
      name: 'Dark',
      mode: 'dark',
      colors: {
        background: '#1f1f1f', panel: '#181818', text: '#cccccc', quiet: '#9d9d9d', selected: '#04395e', onSelected: '#ffffff', button: '#0078d4',
        pass: '#73c991', fail: '#f85149', warning: '#cca700',
        codeBackground: '#1f1f1f', keyword: '#569cd6', string: '#ce9178', number: '#b5cea8', function: '#dcdcaa', type: '#4ec9b0', comment: '#709d5c',
      },
    },
  },
  // By Wimer Hazenberg, as in Visual Studio Code. MIT, Microsoft Corporation.
  {
    id: 'monokai',
    theme: {
      name: 'Monokai',
      mode: 'dark',
      colors: {
        background: '#272822', panel: '#1e1f1c', text: '#f8f8f2', quiet: '#c2c2bf', selected: '#e6db74', onSelected: '#272822', button: '#f8f8f2',
        pass: '#a6e22e', fail: '#f92672', warning: '#fd971f',
        codeBackground: '#272822', keyword: '#fb6b9f', string: '#e6db74', number: '#b084ff', function: '#a6e22e', type: '#66d9ef', comment: '#a09d8c',
      },
    },
  },
  // Visual Studio Code. MIT, Microsoft Corporation.
  {
    id: 'abyss',
    theme: {
      name: 'Abyss',
      mode: 'dark',
      colors: {
        background: '#000c18', panel: '#051336', text: '#6688cc', quiet: '#7486a9', selected: '#08286b', onSelected: '#ffffff', button: '#ddbb88',
        pass: '#22aa44', fail: '#ff9da4', warning: '#ffeead',
        codeBackground: '#000c18', keyword: '#5b81a7', string: '#22aa44', number: '#f280d0', function: '#ddbb88', type: '#ffeebb', comment: '#707ba9',
      },
    },
  },
  // MIT, Ethan Schoonover.
  {
    id: 'solarized-light',
    theme: {
      name: 'Solarized Light',
      mode: 'light',
      colors: {
        background: '#fdf6e3', panel: '#eee8d5', text: '#073642', quiet: '#51656c', selected: '#dfca88', onSelected: '#073642', button: '#073642',
        pass: '#7a8d00', fail: '#dc322f', warning: '#cb4b16',
        codeBackground: '#fdf6e3', keyword: '#606e00', string: '#1e746d', number: '#ba3072', function: '#1e6ca4', type: '#826300', comment: '#616a6a',
      },
    },
  },
  // MIT, Ethan Schoonover.
  {
    id: 'solarized-dark',
    theme: {
      name: 'Solarized Dark',
      mode: 'dark',
      colors: {
        background: '#002b36', panel: '#073642', text: '#b7c2c1', quiet: '#95a3a3', selected: '#005a6f', onSelected: '#ffffff', button: '#2aa198',
        pass: '#859900', fail: '#de3e3b', warning: '#ce5624',
        codeBackground: '#002b36', keyword: '#8fa114', string: '#37a79e', number: '#e072a8', function: '#499ed9', type: '#bb9214', comment: '#8a9a9e',
      },
    },
  },
  // MIT, Dracula Theme.
  {
    id: 'dracula',
    theme: {
      name: 'Dracula',
      mode: 'dark',
      colors: {
        background: '#282a36', panel: '#21222c', text: '#f8f8f2', quiet: '#919cbf', selected: '#bd93f9', onSelected: '#282a36', button: '#f8f8f2',
        pass: '#50fa7b', fail: '#ff5555', warning: '#ffb86c',
        codeBackground: '#282a36', keyword: '#ff79c6', string: '#f1fa8c', number: '#bd93f9', function: '#50fa7b', type: '#8be9fd', comment: '#949fc1',
      },
    },
  },
  // MIT, Sven Greb.
  {
    id: 'nord',
    theme: {
      name: 'Nord',
      mode: 'dark',
      colors: {
        background: '#2e3440', panel: '#3b4252', text: '#eceff4', quiet: '#d8dee9', selected: '#88c0d0', onSelected: '#2e3440', button: '#eceff4',
        pass: '#a3be8c', fail: '#c8777f', warning: '#ebcb8b',
        codeBackground: '#2e3440', keyword: '#93aeca', string: '#a3be8c', number: '#c0a0ba', function: '#88c0d0', type: '#8fbcbb', comment: '#a3abba',
      },
    },
  },
  // MIT, Pavel Pertsev.
  {
    id: 'gruvbox',
    theme: {
      name: 'Gruvbox',
      mode: 'dark',
      colors: {
        background: '#282828', panel: '#3c3836', text: '#ebdbb2', quiet: '#b8ab9a', selected: '#fabd2f', onSelected: '#282828', button: '#ebdbb2',
        pass: '#b8bb26', fail: '#fb4934', warning: '#fe8019',
        codeBackground: '#282828', keyword: '#fc6d5d', string: '#b8bb26', number: '#d3869b', function: '#b8bb26', type: '#fabd2f', comment: '#a6998d',
      },
    },
  },
  // Atom. MIT, GitHub Inc.
  {
    id: 'one-dark',
    theme: {
      name: 'One Dark',
      mode: 'dark',
      colors: {
        background: '#282c34', panel: '#21252b', text: '#abb2bf', quiet: '#969ca8', selected: '#61afef', onSelected: '#282c34', button: '#d7dae0',
        pass: '#98c379', fail: '#e06c75', warning: '#d19a66',
        codeBackground: '#282c34', keyword: '#c980df', string: '#98c379', number: '#d19a66', function: '#61afef', type: '#e5c07b', comment: '#999da5',
      },
    },
  },
  // MIT, Enkia.
  {
    id: 'tokyo-night',
    theme: {
      name: 'Tokyo Night',
      mode: 'dark',
      colors: {
        background: '#1a1b26', panel: '#16161e', text: '#c0caf5', quiet: '#888ca5', selected: '#7aa2f7', onSelected: '#1a1b26', button: '#c0caf5',
        pass: '#9ece6a', fail: '#f7768e', warning: '#e0af68',
        codeBackground: '#1a1b26', keyword: '#bb9af7', string: '#9ece6a', number: '#ff9e64', function: '#7aa2f7', type: '#0db9d7', comment: '#898ea7',
      },
    },
  },
  // Primer. MIT, GitHub Inc.
  {
    id: 'github-light',
    theme: {
      name: 'GitHub Light',
      mode: 'light',
      colors: {
        background: '#ffffff', panel: '#f6f8fa', text: '#1f2328', quiet: '#59636e', selected: '#0969da', onSelected: '#ffffff', button: '#1f883d',
        pass: '#1a7f37', fail: '#d1242f', warning: '#9a6700',
        codeBackground: '#ffffff', keyword: '#cf222e', string: '#0a3069', number: '#0550ae', function: '#6639ba', type: '#953800', comment: '#59636e',
      },
    },
  },
  // Mocha. MIT, Catppuccin.
  {
    id: 'catppuccin',
    theme: {
      name: 'Catppuccin',
      mode: 'dark',
      colors: {
        background: '#1e1e2e', panel: '#181825', text: '#cdd6f4', quiet: '#a6adc8', selected: '#cba6f7', onSelected: '#1e1e2e', button: '#cdd6f4',
        pass: '#a6e3a1', fail: '#f38ba8', warning: '#fab387',
        codeBackground: '#1e1e2e', keyword: '#cba6f7', string: '#a6e3a1', number: '#fab387', function: '#89b4fa', type: '#f9e2af', comment: '#9399b2',
      },
    },
  },
  // Visual Studio Code, Dark High Contrast. MIT, Microsoft Corporation.
  {
    id: 'high-contrast',
    theme: {
      name: 'High contrast',
      mode: 'dark',
      colors: {
        background: '#000000', panel: '#141414', text: '#ffffff', quiet: '#e0e0e0', selected: '#f38518', onSelected: '#000000', button: '#ffffff',
        pass: '#89d185', fail: '#f48771', warning: '#ffd370',
        codeBackground: '#000000', keyword: '#569cd6', string: '#ce9178', number: '#b5cea8', function: '#dcdcaa', type: '#4ec9b0', comment: '#7ca668',
      },
    },
  },
]

export const DEFAULT_THEME = 'graphite'
