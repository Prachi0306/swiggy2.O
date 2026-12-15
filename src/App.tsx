import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { AppShell } from './components/layout/AppShell';
import { HomePage } from './pages/HomePage';
import { DiscoverPage } from './pages/DiscoverPage';
import { RestaurantDetailPage } from './pages/RestaurantDetailPage';
import { CreateRequestPage } from './pages/CreateRequestPage';
import { SmartMatchingPage } from './pages/SmartMatchingPage';
import { SoloFallbackPage } from './pages/SoloFallbackPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { TrackingPage } from './pages/TrackingPage';
import { MyRequestsPage } from './pages/MyRequestsPage';
import { OrdersPage } from './pages/OrdersPage';
import { ProfilePage } from './pages/ProfilePage';

export function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <AppShell>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/discover" element={<DiscoverPage />} />
            <Route path="/restaurant/:restaurantId" element={<RestaurantDetailPage />} />
            <Route path="/create-request/:restaurantId" element={<CreateRequestPage />} />
            <Route path="/matching/:restaurantId" element={<SmartMatchingPage />} />
            <Route path="/matching/:restaurantId/:requestId" element={<SmartMatchingPage />} />
            <Route path="/fallback/:restaurantId" element={<SoloFallbackPage />} />
            <Route path="/checkout/:restaurantId" element={<CheckoutPage />} />
            <Route path="/tracking/:orderId" element={<TrackingPage />} />
            <Route path="/my-requests" element={<MyRequestsPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AppShell>
      </AppProvider>
    </BrowserRouter>
  );
}

export default App;
