import { useEffect } from "react";
import { navigate, returnPath } from "../router";
import { useSession } from "../t3n/session";
import { SignInScreen } from "../ui/SignInScreen";

/** /signin, reached from the header. Goes back to the page the person came from, or to their rooms. */
export function SignInPage() {
  const session = useSession();
  useEffect(() => {
    if (session) navigate(returnPath(location.search), true);
  }, [session]);
  return <SignInScreen />;
}
