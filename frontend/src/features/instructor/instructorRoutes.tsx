import { Navigate, Route } from "react-router-dom";
import InstructorLayout from "../../components/layout/instructor/InstructorLayout";
import InstructorGate from "./InstructorGate";
import { accountRoutes } from "../auth/workspaceRoutes";
import AuthoringPage from "../management/AuthoringPage";
import ReviewDetailPage from "./pages/ReviewDetailPage";
import ReviewQueuePage from "./pages/ReviewQueuePage";
import StaffDiscussionsPage from "../discussions/StaffDiscussionsPage";
import ModerationPage from "../moderation/ModerationPage";
import AnalyticsPage from "../analytics/AnalyticsPage";

export function instructorRoutes() {
  return (
    <Route element={<InstructorGate />}>
      <Route path="/teacher" element={<InstructorLayout />}>
        <Route index element={<Navigate to="reviews" replace />} />
        <Route path="reviews" element={<ReviewQueuePage />} />
        <Route path="reviews/:id" element={<ReviewDetailPage />} />
        <Route path="discussions" element={<StaffDiscussionsPage />} />
        <Route path="moderation" element={<ModerationPage />} />
        <Route path="analytics" element={<AnalyticsPage mode="instructor" />} />
        <Route path="authoring" element={<AuthoringPage />} />
        <Route
          path="courses"
          element={<Navigate to="/teacher/authoring" replace />}
        />
        {/* The grading report is an admin screen; old links go to the queue. */}
        <Route
          path="reports"
          element={<Navigate to="/teacher/reviews" replace />}
        />
        {accountRoutes()}
      </Route>
    </Route>
  );
}
