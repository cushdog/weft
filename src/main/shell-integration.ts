// Shell integration: hook scripts that make the shell narrate its own
// lifecycle with OSC escape sequences, so the renderer can weave the pty
// stream into command blocks.
//
//   OSC 133;A   prompt is about to print
//   OSC 133;B   prompt ended, input begins        (emitted, unused for now)
//   OSC 133;C   command execution begins — output follows
//   OSC 133;D;n command finished with exit code n
//   OSC 7       cwd as a file:// url
//   OSC 7770;C  weft-private: base64 of the command line about to run
//
// Scripts are generated into userData/shell-integration at startup and
// injected per shell: zsh via a ZDOTDIR shim (which sources the user's own
// rc files), bash via --init-file (which sources the usual profile chain),
// fish via --init-command. Unknown shells get no injection and the renderer
// falls back to the classic terminal view.

import { app } from 'electron'
import * as fs from 'fs'
import * as path from 'path'

export type IntegrationKind = 'zsh' | 'bash' | 'fish'

export interface Integration {
  kind: IntegrationKind
  args: string[]
  env: Record<string, string>
}

const ZSHENV = `# Weft shell integration — zsh bootstrap (generated; do not edit)
if [[ -z "$WEFT_USER_ZDOTDIR" ]]; then WEFT_USER_ZDOTDIR="$HOME"; fi
ZDOTDIR="$WEFT_USER_ZDOTDIR"
if [[ -f "$ZDOTDIR/.zshenv" ]]; then builtin source "$ZDOTDIR/.zshenv"; fi
WEFT_USER_ZDOTDIR="\${ZDOTDIR:-$WEFT_USER_ZDOTDIR}"
export WEFT_USER_ZDOTDIR
ZDOTDIR="$WEFT_SHELL_DIR"
`

const ZPROFILE = `# Weft shell integration — zsh profile shim (generated; do not edit)
if [[ -f "$WEFT_USER_ZDOTDIR/.zprofile" ]]; then
  ZDOTDIR="$WEFT_USER_ZDOTDIR"
  builtin source "$WEFT_USER_ZDOTDIR/.zprofile"
  ZDOTDIR="$WEFT_SHELL_DIR"
fi
`

const ZSHRC = `# Weft shell integration — zsh hooks (generated; do not edit)
if [[ -f "$WEFT_USER_ZDOTDIR/.zshrc" ]]; then
  ZDOTDIR="$WEFT_USER_ZDOTDIR"
  builtin source "$WEFT_USER_ZDOTDIR/.zshrc"
fi
# Startup is done — leave the user's ZDOTDIR in place so nested shells,
# .zlogin, and anything that inspects it behave exactly as usual.
ZDOTDIR="$WEFT_USER_ZDOTDIR"

__weft_esc() { builtin printf '\\x1b]%s\\x07' "$1"; }
__weft_cwd() { __weft_esc "7;file://\${HOST:-localhost}$PWD"; }

__weft_precmd() {
  local __weft_st=$?
  if [[ -n "$__weft_ran" ]]; then
    __weft_esc "133;D;$__weft_st"
    __weft_ran=""
  fi
  __weft_cwd
  __weft_esc "133;A"
  # Keep the prompt-end mark glued to PS1 even when a theme rewrites it.
  if [[ "$PS1" != *$'\\x1b]133;B'* ]]; then
    PS1="$PS1%{$(builtin printf '\\x1b]133;B\\x07')%}"
  fi
}

__weft_preexec() {
  __weft_ran=1
  if builtin whence -p base64 >/dev/null 2>&1; then
    __weft_esc "7770;C;$(builtin printf '%s' "$1" | command base64 | command tr -d '\\n')"
  fi
  __weft_esc "133;C"
}

autoload -Uz add-zsh-hook
add-zsh-hook precmd __weft_precmd
add-zsh-hook preexec __weft_preexec
__weft_cwd
`

const BASH_INIT = `# Weft shell integration — bash bootstrap (generated; do not edit)
# --init-file replaces the normal startup chain, so source it ourselves.
if [ -f /etc/profile ]; then . /etc/profile; fi
for __weft_f in "$HOME/.bash_profile" "$HOME/.bash_login" "$HOME/.profile"; do
  if [ -f "$__weft_f" ]; then . "$__weft_f"; break; fi
done
unset __weft_f
if [ -f "$HOME/.bashrc" ] && ! shopt -q login_shell 2>/dev/null; then . "$HOME/.bashrc"; fi

__weft_esc() { printf '\\033]%s\\007' "$1"; }
__weft_ran=""
__weft_armed=""
__weft_st=0
__weft_capture() { __weft_st=$?; }
__weft_preexec() {
  [ -n "$COMP_LINE" ] && return
  [ -z "$__weft_armed" ] && return
  case "$BASH_COMMAND" in __weft_*) return ;; esac
  __weft_armed=""
  __weft_ran=1
  if command -v base64 >/dev/null 2>&1; then
    __weft_esc "7770;C;$(printf '%s' "$BASH_COMMAND" | base64 | tr -d '\\n')"
  fi
  __weft_esc "133;C"
}
__weft_precmd() {
  if [ -n "$__weft_ran" ]; then
    __weft_esc "133;D;$__weft_st"
    __weft_ran=""
  fi
  __weft_esc "7;file://\${HOSTNAME:-localhost}$PWD"
  __weft_esc "133;A"
  __weft_armed=1
}
trap '__weft_preexec' DEBUG
PROMPT_COMMAND="__weft_capture\${PROMPT_COMMAND:+;$PROMPT_COMMAND};__weft_precmd"
PS1="$PS1\\[\\033]133;B\\007\\]"
__weft_esc "7;file://\${HOSTNAME:-localhost}$PWD"
`

const FISH_INIT = `# Weft shell integration — fish hooks (generated; do not edit)
function __weft_preexec --on-event fish_preexec
  set -g __weft_ran 1
  if type -q base64
    printf '\\e]7770;C;%s\\a' (printf '%s' "$argv[1]" | base64 | tr -d '\\n')
  end
  printf '\\e]133;C\\a'
end
function __weft_precmd --on-event fish_prompt
  set -l __weft_st $status
  if set -q __weft_ran
    printf '\\e]133;D;%s\\a' $__weft_st
    set -e __weft_ran
  end
  printf '\\e]7;file://%s%s\\a' (hostname) $PWD
  printf '\\e]133;A\\a'
end
printf '\\e]7;file://%s%s\\a' (hostname) $PWD
`

let dir: string | null = null

/** Write (or refresh) the hook scripts. Failure disables integration only. */
export function ensureIntegrationScripts(): void {
  try {
    const base = path.join(app.getPath('userData'), 'shell-integration')
    fs.mkdirSync(path.join(base, 'zdotdir'), { recursive: true })
    fs.writeFileSync(path.join(base, 'zdotdir', '.zshenv'), ZSHENV)
    fs.writeFileSync(path.join(base, 'zdotdir', '.zprofile'), ZPROFILE)
    fs.writeFileSync(path.join(base, 'zdotdir', '.zshrc'), ZSHRC)
    fs.writeFileSync(path.join(base, 'weft.bash'), BASH_INIT)
    fs.writeFileSync(path.join(base, 'weft.fish'), FISH_INIT)
    dir = base
  } catch (err) {
    console.error('[weft] shell integration scripts unavailable:', err)
    dir = null
  }
}

function quoteFish(p: string): string {
  return "'" + p.replace(/'/g, "\\'") + "'"
}

/** How to launch `shell` with hooks injected, or null for unknown shells. */
export function integrationFor(shell: string): Integration | null {
  if (!dir) return null
  const name = path.basename(shell)
  if (name === 'zsh') {
    const shim = path.join(dir, 'zdotdir')
    return {
      kind: 'zsh',
      args: ['-l'],
      env: {
        ZDOTDIR: shim,
        WEFT_SHELL_DIR: shim,
        WEFT_USER_ZDOTDIR: process.env.ZDOTDIR ?? ''
      }
    }
  }
  if (name === 'bash') {
    // --init-file replaces -l; the script sources the profile chain itself.
    return { kind: 'bash', args: ['--init-file', path.join(dir, 'weft.bash')], env: {} }
  }
  if (name === 'fish') {
    return {
      kind: 'fish',
      args: ['-l', '--init-command', 'source ' + quoteFish(path.join(dir, 'weft.fish'))],
      env: {}
    }
  }
  return null
}
