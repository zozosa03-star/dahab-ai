import React from 'react';
import { createRoot } from 'react-dom/client';
import ChatExperience from './ChatExperience.jsx';
import './styles.css';

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || String(error || 'Unknown startup error')
    };
  }

  componentDidCatch(error, info) {
    console.error('Dahab AI startup error:', error, info?.componentStack || '');
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="dh-login" dir="rtl">
          <div className="dh-login-card" role="alert">
            <div className="dh-logo">ذ</div>
            <h1>دهب AI</h1>
            <p>حدث خطأ أثناء تشغيل النسخة التجريبية.</p>
            <pre dir="ltr" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', textAlign: 'left', color: '#ffb9a8', fontSize: '11px', marginTop: '12px' }}>{this.state.errorMessage}</pre>
            <small>أعد تحميل الصفحة بعد وصول التحديث.</small>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootElement = document.getElementById('root');

if (rootElement) {
  createRoot(rootElement).render(
    <React.StrictMode>
      <AppErrorBoundary>
        <ChatExperience />
      </AppErrorBoundary>
    </React.StrictMode>
  );
} else {
  document.body.textContent = 'تعذّر العثور على مساحة تشغيل دهب AI.';
}
