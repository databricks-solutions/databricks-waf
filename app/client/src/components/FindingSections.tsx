import type { ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@databricks/appkit-ui/react';

/** Print keeps the complete document; screen readers navigate one clearly labelled panel at a time. */
export function FindingSections({
  printed,
  evidence,
  guidance,
  history,
}: {
  readonly printed: boolean;
  readonly evidence: ReactNode;
  readonly guidance: ReactNode;
  readonly history: ReactNode;
}) {
  if (printed)
    return (
      <>
        {evidence}
        {guidance}
        {history}
      </>
    );
  return (
    <Tabs defaultValue="evidence" className="wa-finding-tabs">
      <TabsList aria-label="Requirement detail" className="wa-finding-tab-list">
        <TabsTrigger value="evidence">Evidence</TabsTrigger>
        <TabsTrigger value="guidance">Guidance</TabsTrigger>
        <TabsTrigger value="history">History & work</TabsTrigger>
      </TabsList>
      <TabsContent value="evidence" forceMount className="wa-finding-tab-panel">
        {evidence}
      </TabsContent>
      <TabsContent value="guidance" forceMount className="wa-finding-tab-panel">
        {guidance}
      </TabsContent>
      <TabsContent value="history" forceMount className="wa-finding-tab-panel">
        {history}
      </TabsContent>
    </Tabs>
  );
}
