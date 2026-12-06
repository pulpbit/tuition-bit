export function ClerkProvider({ children }) {
  return children;
}
export function SignedIn({ children }) {
  return children;
}
export function SignedOut({ children }) {
  return null;
}
export function SignIn() {
  return (
    <div className="space-y-3">
      <div className="h-9 rounded-xl bg-ink-100" />
      <div className="h-9 rounded-xl bg-ink-100" />
      <div className="h-9 rounded-xl bg-brand-600" />
    </div>
  );
}
export function UserButton() {
  return <div className="grid h-9 w-9 place-items-center rounded-full bg-brand-100 text-xs font-bold text-brand-700">AR</div>;
}
export function useUser() {
  return {
    isLoaded: true,
    user: {
      firstName: 'Aditi',
      lastName: 'Rao',
      primaryEmailAddress: { emailAddress: 'aditi.rao@example.com' },
    },
  };
}
export function useAuth() {
  return { getToken: async () => 'mock-token', isSignedIn: true };
}