import { LoginForm } from './login-form';

export default function LoginPage() {
  return (
    <main className="mx-auto max-w-md px-6 py-16">
      <h1 className="text-3xl font-semibold">Owner sign in</h1>
      <LoginForm />
    </main>
  );
}
