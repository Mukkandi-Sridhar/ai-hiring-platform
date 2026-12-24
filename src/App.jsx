import { Component, Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import SiteLayout from './components/SiteLayout';
import { Button, Empty, FeedbackProvider } from './components/ui';
import HomePage from './pages/HomePage';
import JobPage from './pages/JobPage';
import NotFoundPage from './pages/NotFoundPage';

// Applicants never download the admin workspace.
const InterviewPage = lazy(() => import('./pages/InterviewPage'));
const AdminApp = lazy(() => import('./admin/AdminApp'));

class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="mx-auto max-w-xl px-5 py-24">
        <Empty title="Something broke on this page" action={<Button variant="primary" onClick={() => location.reload()}>Reload</Button>}>
          Saved changes are safe. Reloading usually fixes it.
        </Empty>
      </div>
    );
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <FeedbackProvider>
        <Suspense fallback={null}>
          <Routes>
            <Route element={<SiteLayout />}>
              <Route index element={<HomePage />} />
              <Route path="jobs/:slug" element={<JobPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
            <Route path="interview" element={<InterviewPage />} />
            <Route path="admin/*" element={<AdminApp />} />
          </Routes>
        </Suspense>
      </FeedbackProvider>
    </ErrorBoundary>
  );
}
