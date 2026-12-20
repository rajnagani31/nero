import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { RefreshCw, CheckCircle2, AlertCircle } from "lucide-react";
import { finishGithubInstall } from "@/utils/github";

export const GithubCallbackPage: React.FC = () => {
  const navigate = useNavigate();
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    window.history.replaceState({}, document.title, window.location.pathname);
    let timer: number | undefined;
    let active = true;
    finishGithubInstall(params).then((connected) => {
      if (!active || !connected) return;
      setStatus("success");
      timer = window.setTimeout(() => navigate("/dashboard/repositories", { replace: true }), 1200);
    }).catch((err: unknown) => {
      if (!active) return;
      setStatus("error");
      setErrorMessage(err instanceof Error ? err.message : "Could not connect to GitHub.");
    });
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [navigate]);

  return (
    <div className="min-h-screen bg-[#121212] text-white flex items-center justify-center p-4 font-sans">
      <div className="bg-[#1F1F1F] border border-[#333333] rounded-lg p-8 max-w-md w-full text-center space-y-4 shadow-xl">
        {status === "loading" && (
          <>
            <RefreshCw className="w-12 h-12 text-[#22C55E] animate-spin mx-auto" />
            <h2 className="text-xl font-bold text-gray-100">Connecting GitHub App...</h2>
            <p className="text-sm text-gray-400">
              Synchronizing repositories and linking your account session.
            </p>
          </>
        )}

        {status === "success" && (
          <>
            <CheckCircle2 className="w-12 h-12 text-[#22C55E] mx-auto" />
            <h2 className="text-xl font-bold text-gray-100">Successfully Connected!</h2>
            <p className="text-sm text-gray-400">
              Redirecting to your connected repositories dashboard...
            </p>
          </>
        )}

        {status === "error" && (
          <>
            <AlertCircle className="w-12 h-12 text-red-500 mx-auto" />
            <h2 className="text-xl font-bold text-gray-100">Connection Issue</h2>
            <p className="text-sm text-red-400">{errorMessage}</p>
            <button onClick={() => navigate("/dashboard/repositories", { replace: true })}>Return to repositories</button>
          </>
        )}
      </div>
    </div>
  );
};
