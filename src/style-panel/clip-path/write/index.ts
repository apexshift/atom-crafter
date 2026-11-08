// consumer: ClipPath view — clip-path writes, no React.
//
//   writer  throttled apply/clear sink: coalesces bursts, skips repeats, none → clear
//
// The target (selector + breakpoint) and undo are the host's: the view is given
// apply/clear callbacks by the style panel and never resolves a style itself.
export {
  type ClipPathWriter,
  createClipPathWriter,
} from './writer'
