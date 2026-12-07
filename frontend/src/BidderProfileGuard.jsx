import { Navigate, Outlet, useLocation, useOutletContext } from 'react-router-dom';


export default function BidderProfileGuard() {
  const user = useOutletContext();
  const location = useLocation();

  if (user?.role === 'BIDDER' && !user.is_profile_complete) {
    const next = `${location.pathname}${location.search}`;
    return (
      <Navigate
        to={`/bidder-profile?next=${encodeURIComponent(next)}`}
        replace
      />
    );
  }

  return <Outlet context={user} />;
}