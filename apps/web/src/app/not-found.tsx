// RoamCut. Author: Ajay Reddy Gopu
import { PublicPage } from '@/components/public-page';

/** For links that are wrong, private or finished. */
export default function NotFound() {
  return (
    <PublicPage>
      <h1 className="text-3xl">Nothing here</h1>
      <p className="text-lg text-muted-foreground">This link is wrong, or it has been switched off. Ask whoever sent it for a new one.</p>
    </PublicPage>
  );
}
