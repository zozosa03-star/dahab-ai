import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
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
        <div className="login-screen">
          <div className="login-card" role="alert">
            <span className="brand-mark">ذ</span>
            <h1>دهب AI</h1>
            <p>حدث خطأ أثناء تشغيل التطبيق.</p>
            <small>تفاصيل الخطأ لمساعدتنا في إصلاحه:</small>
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
        <App />
      </AppErrorBoundary>
    </React.StrictMode>
  );
} else {
  document.body.textContent = 'تعذّر العثور على مساحة تشغيل دهب AI.';
}
