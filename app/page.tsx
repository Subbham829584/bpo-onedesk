import { readWorkspaceData } from "@/lib/store";
import { OneDeskApp } from "@/components/OneDeskApp";

export default function HomePage() {
  const initialData = readWorkspaceData();
  return <OneDeskApp initialData={initialData} />;
}
