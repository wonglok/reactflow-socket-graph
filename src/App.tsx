import { Navigate, Route, Routes } from "react-router-dom";
import EditorPage from "./pages/EditorPage";
import IntroPage from "./pages/IntroPage";
import ProjectsPage from "./pages/ProjectsPage";
import TrashBucketPage from "./pages/TrashBucketPage";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<IntroPage />} />
      <Route path="/projects" element={<ProjectsPage />} />
      <Route path="/trash-bucket" element={<TrashBucketPage />} />
      <Route path="/editor/:projectId" element={<EditorPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
