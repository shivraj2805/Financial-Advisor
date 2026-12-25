import React, { useState } from "react";
import NavBar from "./NavBar";

const AppLayout = ({ children, className = "" }) => {
  const [language, setLanguage] = useState("en");

  return (
    <div className={`min-h-screen flex flex-col ${className}`}>
      <NavBar
        language={language}
        toggleLanguage={() => setLanguage((prev) => (prev === "en" ? "hi" : "en"))}
      />
      <main className="flex-1 pt-16 pb-24">
        {children}
      </main>
    </div>
  );
};

export default AppLayout;
