// consumer: eager-load every manager-bodies/*.tsx so each module can self-register
// Adding a Manager tab: create manager-views/foo.ts (rail) plus manager-bodies/foo.tsx (body).
import.meta.glob('../panels/manager-bodies/*.tsx', { eager: true });
import '../features/pages/pages.tsx';
import '../features/structure/structure.tsx';
import '../features/assets/assets.tsx';
import '../features/cms/cms.tsx';
import '../features/data-sources/data-sources.tsx';
import '../features/tours/tours.tsx';
import '../features/props/prop-schema.tsx';
import '../features/git/history.tsx';
import '../features/variables/variables.tsx';
import '../features/design-system/framework.tsx';
import './layoutsBody.ts';
