// consumer: IDE-mode workspace placeholder until Monaco buffers land (#590).
// Keeps the geography so Visual workspace can unmount cleanly on enter.

export default function IdeShell() {
  return (
    <div className="ide-shell" role="region" aria-label="IDE">
      <div className="ide-shell-placeholder">
        <p className="ide-shell-placeholder-title">IDE</p>
        <p className="ide-shell-placeholder-body">
          Open a file once the editor lands. Mode toggle or ⌘\ returns to Visual.
        </p>
      </div>
    </div>
  );
}
