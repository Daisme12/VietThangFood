import React, { lazy } from 'react';
import { Route } from 'react-router-dom';
import { ShowcaseLayout } from './components/ShowcaseLayout';

const HomePage = lazy(() =>
  import('./pages/HomePage').then((m) => ({ default: m.HomePage })),
);
const CatalogOverviewPage = lazy(() =>
  import('./pages/CatalogOverviewPage').then((m) => ({
    default: m.CatalogOverviewPage,
  })),
);
const CoffeePage = lazy(() =>
  import('./pages/CoffeePage').then((m) => ({ default: m.CoffeePage })),
);
const SpecialTeaPage = lazy(() =>
  import('./pages/SpecialTeaPage').then((m) => ({ default: m.SpecialTeaPage })),
);
const FreshJuicePage = lazy(() =>
  import('./pages/FreshJuicePage').then((m) => ({ default: m.FreshJuicePage })),
);
const GingerTeaPage = lazy(() =>
  import('./pages/GingerTeaPage').then((m) => ({ default: m.GingerTeaPage })),
);
const PannaCottaPage = lazy(() =>
  import('./pages/PannaCottaPage').then((m) => ({ default: m.PannaCottaPage })),
);
const ClassicMilkTeaPage = lazy(() =>
  import('./pages/ClassicMilkTeaPage').then((m) => ({
    default: m.ClassicMilkTeaPage,
  })),
);
const GoodPrice250Page = lazy(() =>
  import('./pages/GoodPrice250Page').then((m) => ({
    default: m.GoodPrice250Page,
  })),
);
const NewWavesPage = lazy(() =>
  import('./pages/NewWavesPage').then((m) => ({ default: m.NewWavesPage })),
);
const B2BSolutionPage = lazy(() =>
  import('./pages/B2BSolutionPage').then((m) => ({ default: m.B2BSolutionPage })),
);
const AboutPage = lazy(() =>
  import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })),
);
const PartnerPage = lazy(() =>
  import('./pages/PartnerPage').then((m) => ({ default: m.PartnerPage })),
);
const FeedbackPage = lazy(() =>
  import('./pages/FeedbackPage').then((m) => ({ default: m.FeedbackPage })),
);

export const ShowcaseHomeElement: React.FC = () => (
  <React.Fragment>
    <HomePage />
  </React.Fragment>
);

export const showcasePublicRoutes = (
  <Route element={<ShowcaseLayout />}>
    <Route path="/trang-chu" element={<HomePage />} />
    <Route path="/danh-muc" element={<CatalogOverviewPage />} />
    <Route path="/danh-muc/coffee" element={<CoffeePage />} />
    <Route path="/danh-muc/special-tea" element={<SpecialTeaPage />} />
    <Route path="/danh-muc/fresh-juice" element={<FreshJuicePage />} />
    <Route path="/danh-muc/tra-gung" element={<GingerTeaPage />} />
    <Route path="/danh-muc/panna-cotta" element={<PannaCottaPage />} />
    <Route path="/danh-muc/classic-330ml" element={<ClassicMilkTeaPage />} />
    <Route path="/danh-muc/good-price-250ml" element={<GoodPrice250Page />} />
    <Route path="/danh-muc/new-waves" element={<NewWavesPage />} />
    <Route path="/danh-muc/giai-phap-chuoi" element={<B2BSolutionPage />} />
    <Route path="/ve-chung-toi" element={<AboutPage />} />
    <Route path="/doi-tac" element={<PartnerPage />} />
    <Route path="/phan-anh" element={<FeedbackPage />} />
  </Route>
);
