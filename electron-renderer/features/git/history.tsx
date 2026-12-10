// consumer: Manager body for the History view
import HistoryPanel from './HistoryPanel.tsx';
import { ManagerBodyRegistry } from '../../panels/PanelBodyRegistry.ts';
import { useEditorPanel } from '../../panels/editorPanelContext.tsx';
import { usePageStore, selectProject } from '../../client/page/usePageStore.ts';
import { useGitStore, selectGitInfo, selectPreviewRef } from '../../client/git/useGitStore.ts';

function HistoryBody() {
  const project = usePageStore(selectProject);
  const gitInfo = useGitStore(selectGitInfo);
  const previewRef = useGitStore(selectPreviewRef);
  const {
    showToast,
    refreshGit,
    previewCommit,
    exitCommitPreview,
    openHistoryFile,
    restoreHistoryFile,
    restoreHistoryProject,
    switchHistoryBranch,
    mergeHistoryBranch,
    deleteHistoryBranch,
  } = useEditorPanel();
  return (
    <HistoryPanel
      project={project}
      gitInfo={gitInfo}
      previewRef={previewRef}
      onRefreshGit={refreshGit}
      showToast={showToast}
      onOpenFile={openHistoryFile}
      onPreviewCommit={previewCommit}
      onExitPreview={exitCommitPreview}
      onRestoreFile={restoreHistoryFile}
      onRestoreProject={restoreHistoryProject}
      onSwitchBranch={switchHistoryBranch}
      onMergeBranch={mergeHistoryBranch}
      onDeleteBranch={deleteHistoryBranch}
    />
  );
}

ManagerBodyRegistry.register({
  id: 'history',
  title: <h2>History</h2>,
  render: () => <HistoryBody />,
});
