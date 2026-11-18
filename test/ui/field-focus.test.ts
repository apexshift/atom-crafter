// Clicking a field puts the caret in that field.
// This test requires real mouse events and browser label forwarding —
// jsdom has no layout, no label forwarding, and no real focus-on-press.

test.skip('field-focus — needs Electron for real focus and label forwarding (jsdom has no layout)');
