import { RedemptionManagement } from './pages/RedemptionManagement';
import { OfferSubmissions } from './pages/OfferSubmissions';
import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AdminLayout } from './components/layout/AdminLayout';
import { AdminLogin } from './pages/AdminLogin';
import { Dashboard } from './pages/Dashboard';
import { Campaigns } from './pages/Campaigns';
import { CreateEditCampaign } from './pages/CreateEditCampaign';
import { Tasks } from './pages/Tasks';
import { CreateEditTask } from './pages/CreateEditTask';
import { TaskCompletions } from './pages/TaskCompletions';
import { FraudReviewQueue } from './pages/FraudReviewQueue';
import { AuditLogs } from './pages/AuditLogs';
import { AdminProfile } from './pages/AdminProfile';
import { NewsManagement } from './pages/NewsManagement';
import { CategoriesManagement } from './pages/CategoriesManagement';
import { OffersManagement } from './pages/OffersManagement';
import { CreateEditOffer } from './pages/CreateEditOffer';
import { BannersManagement } from './pages/BannersManagement';
import { PlayEarnManagement } from './pages/PlayEarnManagement';
import { CashbackManagement } from './pages/CashbackManagement';
import { VideosManagement } from './pages/VideosManagement';
import { ReferralManagement } from './pages/ReferralManagement';
import { AdManagement } from './pages/AdManagement';
import { NotificationsManagement } from './pages/NotificationsManagement';
import { AdvertiserManagement } from './pages/AdvertiserManagement';
import { AdvertiserPortal } from './pages/AdvertiserPortal';
import { RechargeManagement } from './pages/RechargeManagement';
import { MeetingsManagement } from './pages/MeetingsManagement';
import { DailyAttendanceSettings } from './pages/DailyAttendanceSettings';
import { SocialMediaManagement } from './pages/SocialMediaManagement';
import { AcademyManagement } from './pages/AcademyManagement';
import { MarketingMaterialsManagement } from './pages/MarketingMaterialsManagement';
import { SupportAndFinancialManagement } from './pages/SupportAndFinancialManagement';
import { FeatureControlsManagement } from './pages/FeatureControlsManagement';
import { Offer18Management } from './pages/Offer18Management';
import { SubAdminManagement } from './pages/SubAdminManagement';
import { Loader2 } from 'lucide-react';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-obsidian-950 text-emerald-400">
        <Loader2 className="w-8 h-8 animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<AdminLogin />} />
          <Route path="/advertiser/*" element={<AdvertiserPortal />} />

          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AdminLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="campaigns" element={<Campaigns />} />
            <Route path="campaigns/new" element={<CreateEditCampaign />} />
            <Route path="campaigns/:id/edit" element={<CreateEditCampaign />} />
            <Route path="tasks" element={<Tasks />} />
            <Route path="tasks/new" element={<CreateEditTask />} />
            <Route path="tasks/:id/edit" element={<CreateEditTask />} />
            <Route path="completions" element={<TaskCompletions />} />
            <Route path="fraud-queue" element={<FraudReviewQueue />} />
            <Route path="news" element={<NewsManagement />} />
            <Route path="categories" element={<CategoriesManagement />} />
            <Route path="redemptions" element={<RedemptionManagement />} />
            <Route path="offer-submissions" element={<OfferSubmissions />} />
              <Route path="offers" element={<OffersManagement />} />
            <Route path="offers/new" element={<CreateEditOffer />} />
            <Route path="offers/:id/edit" element={<CreateEditOffer />} />
            <Route path="banners" element={<BannersManagement />} />
            <Route path="play-earn" element={<PlayEarnManagement />} />
            <Route path="cashback" element={<CashbackManagement />} />
            <Route path="videos" element={<VideosManagement />} />
            <Route path="meetings" element={<MeetingsManagement />} />
            <Route path="attendance" element={<DailyAttendanceSettings />} />
            <Route path="social-media" element={<SocialMediaManagement />} />
            <Route path="academy" element={<AcademyManagement />} />
            <Route path="marketing-materials" element={<MarketingMaterialsManagement />} />
            <Route path="support-financial" element={<SupportAndFinancialManagement />} />
            <Route path="module-controls" element={<FeatureControlsManagement />} />
            <Route path="offer18" element={<Offer18Management />} />
            <Route path="sub-admins" element={<SubAdminManagement />} />
            <Route path="referrals" element={<ReferralManagement />} />
            <Route path="ads" element={<AdManagement />} />
            <Route path="notifications" element={<NotificationsManagement />} />
            <Route path="advertisers" element={<AdvertiserManagement />} />
            <Route path="recharges" element={<RechargeManagement />} />
            <Route path="audit-logs" element={<AuditLogs />} />
            <Route path="profile" element={<AdminProfile />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
};
export default App;
