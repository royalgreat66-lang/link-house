import { signOut } from 'firebase/auth';
import { auth } from '../../utils/firebase';
import '../AuthScreen/AuthScreen.css';

export default function LoadError({ error }) {
    const message = error.code === 'permission-denied'
        ? 'Firebase refused access. Publish the rules from firestore.rules in Firestore > Rules.'
        : 'Your links are safe, but they could not be loaded. Check your connection and try again.';

    return (
        <div id="authScreen">
            <div style={{ textAlign: 'center' }}>
                <h2>Link House</h2>
                <p className="auth-error" role="alert">{message}</p>
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
                <button className="export-btn" onClick={() => window.location.reload()}>Try again</button>
                <button className="signout-btn" onClick={() => signOut(auth)}>Sign out</button>
            </div>
        </div>
    );
}
