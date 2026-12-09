// consumer: eager-load every inspector-bodies/*.tsx so each module can self-register
import.meta.glob('./inspector-bodies/*.tsx', { eager: true });
import '../features/style-panel/style.tsx';
import '../features/props/props.tsx';
