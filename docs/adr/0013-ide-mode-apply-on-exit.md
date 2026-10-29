# IDE mode uses apply-on-exit sync

IDE mode keeps Monaco buffers in memory and syncs them to the page model only when
leaving the mode (Apply writes dirty buffers then reloads; Discard abandons dirty
buffers then reloads). Live or debounced sync into the page model while still in IDE
is deferred until TemplateCodec is proven robust under partial / mid-edit states.
Cmd+S may write the active file to disk without leaving IDE; that is a disk save, not
a page-model sync.
