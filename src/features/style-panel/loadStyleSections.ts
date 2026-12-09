// consumer: eager-load every *Section.tsx so each module can self-register
// Adding a new style section: create `FooSection.tsx` that calls
// StyleSectionRegistry.register at module level. No EmbedEditor edit required.
import.meta.glob('./*Section.tsx', { eager: true })
