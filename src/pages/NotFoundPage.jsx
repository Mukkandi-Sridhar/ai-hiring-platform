import { Link } from 'react-router-dom';
import { Empty, buttonClass } from '../components/ui';

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-5xl px-5 py-16">
      <Empty title="Page not found" action={<Link to="/" className={buttonClass('primary')}>See open roles</Link>}>
        The link may be old or mistyped.
      </Empty>
    </div>
  );
}
