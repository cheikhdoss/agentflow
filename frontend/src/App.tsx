import { useEffect, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { ApiSettingsModal } from './components/layout/ApiSettingsModal';
import { ToastBanner } from './components/layout/ToastBanner';
import { TopToolbar } from './components/layout/TopToolbar';
import { WorkflowCanvas } from './components/canvas/WorkflowCanvas';
import { LeftPalette } from './components/panels/LeftPalette';
import { RightDrawer } from './components/panels/RightDrawer';
import { useWorkflowStore } from './store/useWorkflowStore';

export default function App() {
  const checkBackendAndLoad = useWorkflowStore((s) => s.checkBackendAndLoad);
  const [apiModalOpen, setApiModalOpen] = useState(false);

  useEffect(() => {
    void checkBackendAndLoad();
  }, [checkBackendAndLoad]);

  return (
    <ReactFlowProvider>
      <div className="h-[100dvh] w-screen flex flex-col overflow-hidden bg-white text-[#09090B]">
        <TopToolbar onOpenApiSettings={() => setApiModalOpen(true)} />
        <main className="flex-1 flex min-h-0 overflow-hidden bg-white">
          <LeftPalette onOpenApiSettings={() => setApiModalOpen(true)} />
          <WorkflowCanvas />
          <RightDrawer onOpenApiSettings={() => setApiModalOpen(true)} />
        </main>
        <ApiSettingsModal
          open={apiModalOpen}
          onClose={() => setApiModalOpen(false)}
        />
        <ToastBanner />
      </div>
    </ReactFlowProvider>
  );
}
