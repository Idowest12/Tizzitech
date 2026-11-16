import React, { useState } from "react";
import {
  ShoppingCart,
  Package,
  Search,
  Zap,
  LogIn,
  LogOut,
  Map,
  User,
  UserPlus,
  ChevronDown,
  Menu,
  X,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { Category } from "../types";

interface HeaderProps {
  cartCount: number;
  onOpenCart: () => void;
  onOpenTracking: () => void;
  onOpenProfile: () => void;
  onOpenAuth: () => void;
  onOpenAbout: () => void;
  onSelectCategory: (
    category: Category | "All" | "Tech" | "Accessories",
  ) => void;
  selectedCategory: Category | "All" | "Tech" | "Accessories";
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  onGoHome: () => void;
  onSearchStart?: () => void;
  onOpenTechOfTheDay: () => void;
  onOpenLaunchWaitlist?: () => void;
  currentView?: string;
}

export function Header({
  cartCount,
  onOpenCart,
  onOpenTracking,
  onOpenProfile,
  onOpenAuth,
  onOpenAbout,
  onOpenTechOfTheDay,
  onOpenLaunchWaitlist,
  onSelectCategory,
  selectedCategory,
  searchQuery,
  setSearchQuery,
  onGoHome,
  onSearchStart,
  currentView,
}: HeaderProps) {
  const { user, role, logOut } = useAuth();
  const [openDropdown, setOpenDropdown] = useState<
    "tech" | "accessories" | "tech_m" | "accessories_m" | null
  >(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const dropdownRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setOpenDropdown(null);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [dropdownRef]);

  const handleCategoryClick = (cat: Category) => {
    onSelectCategory(cat);
    setOpenDropdown(null);
  };

  const handleLogoClick = () => {
    onGoHome();
    setOpenDropdown(null);
  };

  const handleShopClick = () => {
    onGoHome();
    setOpenDropdown(null);
  };

  const handleAboutClick = () => {
    onOpenAbout();
    setOpenDropdown(null);
  };

  const handleTrackingClick = () => {
    onOpenTracking();
    setOpenDropdown(null);
  };

  const handleProfileClick = () => {
    onOpenProfile();
    setOpenDropdown(null);
  };

  const handleAuthClick = () => {
    onOpenAuth();
    setOpenDropdown(null);
  };

  const handleCartClick = () => {
    onOpenCart();
    setOpenDropdown(null);
  };

  const handleLogOut = () => {
    logOut();
    setOpenDropdown(null);
  };

  return (
    <header
      ref={dropdownRef}
      className="sticky top-0 z-50 w-full border-b border-neutral-900 bg-neutral-950/95 backdrop-blur-md shadow-md shadow-black/40"
    >
      <div className="mx-auto flex h-16 sm:h-20 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            handleLogoClick();
          }}
          aria-label="Tizzitech - The Brand Behind The Gear"
          className="flex items-center gap-3 font-black text-2xl tracking-tighter text-white cursor-pointer group font-serif uppercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg p-1"
        >
          {/* Logo Image */}
          <img
            src="/logo-icon.svg"
            alt=""
            aria-hidden="true"
            className="h-9 w-9 object-contain rounded-lg drop-shadow-[0_0_12px_rgba(2,132,199,0.5)] group-hover:scale-105 transition-transform"
          />
          <span className="flex items-center">
            Tizzi<span className="text-blue-500">tech</span>
          </span>
        </a>

        {/* Center Navigation Links (Desktop) */}
        <nav className="hidden md:flex flex-nowrap justify-center flex-1 mx-2 lg:mx-4 items-center gap-3 lg:gap-5 xl:gap-6 text-xs lg:text-sm font-semibold tracking-wider uppercase text-neutral-400">
          <div className="relative shrink-0">
            <button
              onClick={() => {
                setOpenDropdown(openDropdown === "tech" ? null : "tech");
                onSelectCategory("Tech");
              }}
              className={`hover:text-white transition-colors flex items-center gap-1 whitespace-nowrap ${openDropdown === "tech" || selectedCategory === "Tech" ? "text-white font-bold" : ""}`}
            >
              Tizzitech Store{" "}
              <ChevronDown
                className={`w-4 h-4 transition-transform ${openDropdown === "tech" ? "rotate-180" : ""}`}
              />
            </button>
            {openDropdown === "tech" && (
              <div className="absolute top-full left-0 mt-2 w-48 bg-neutral-900 border border-neutral-800 rounded-md shadow-xl overflow-hidden py-2 z-50 animate-in slide-in-from-top-2 duration-200">
                <button
                  onClick={() => handleCategoryClick("Laptops")}
                  className="block w-full text-left px-4 py-2 hover:bg-neutral-800 text-white transition-colors"
                >
                  Laptops
                </button>
                <button
                  onClick={() => handleCategoryClick("Phones")}
                  className="block w-full text-left px-4 py-2 hover:bg-neutral-800 text-white transition-colors"
                >
                  Phones
                </button>
              </div>
            )}
          </div>

          <div className="relative shrink-0">
            <button
              onClick={() => {
                setOpenDropdown(
                  openDropdown === "accessories" ? null : "accessories",
                );
                onSelectCategory("Accessories");
              }}
              className={`hover:text-white transition-colors flex items-center gap-1 whitespace-nowrap ${openDropdown === "accessories" || selectedCategory === "Accessories" ? "text-white font-bold" : ""}`}
            >
              Accessories{" "}
              <ChevronDown
                className={`w-4 h-4 transition-transform ${openDropdown === "accessories" ? "rotate-180" : ""}`}
              />
            </button>
            {openDropdown === "accessories" && (
              <div className="absolute top-full left-0 mt-2 w-56 bg-neutral-900 border border-neutral-800 rounded-md shadow-xl overflow-hidden py-2 z-50 animate-in slide-in-from-top-2 duration-200">
                <button
                  onClick={() => handleCategoryClick("Earpod")}
                  className="block w-full text-left px-4 py-2 hover:bg-neutral-800 text-white transition-colors"
                >
                  Earpods
                </button>
                <button
                  onClick={() => handleCategoryClick("Earpiece")}
                  className="block w-full text-left px-4 py-2 hover:bg-neutral-800 text-white transition-colors"
                >
                  Earpieces
                </button>
                <button
                  onClick={() => handleCategoryClick("Keyboards")}
                  className="block w-full text-left px-4 py-2 hover:bg-neutral-800 text-white transition-colors"
                >
                  Keyboards
                </button>
                <button
                  onClick={() => handleCategoryClick("Mouse")}
                  className="block w-full text-left px-4 py-2 hover:bg-neutral-800 text-white transition-colors"
                >
                  Mouse
                </button>
                <button
                  onClick={() => handleCategoryClick("Case Protector")}
                  className="block w-full text-left px-4 py-2 hover:bg-neutral-800 text-white transition-colors"
                >
                  Pouch / Case Protector
                </button>
                <button
                  onClick={() => handleCategoryClick("Screen Guard")}
                  className="block w-full text-left px-4 py-2 hover:bg-neutral-800 text-white transition-colors"
                >
                  Screen Guard
                </button>
                <button
                  onClick={() => handleCategoryClick("Chargers")}
                  className="block w-full text-left px-4 py-2 hover:bg-neutral-800 text-white transition-colors"
                >
                  Chargers
                </button>
              </div>
            )}
          </div>

          <button
            onClick={() => {
              onOpenTechOfTheDay();
              setOpenDropdown(null);
            }}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Tech of the day
          </button>
          <button
            onClick={handleAboutClick}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            About
          </button>
          <button
            onClick={handleTrackingClick}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Track Order
          </button>
        </nav>

        <div className="flex items-center justify-end gap-2.5 sm:gap-3 lg:gap-5 shrink-0 min-w-0">
          {currentView !== "profile" && (
            <div className="hidden md:block w-28 lg:w-44 xl:w-56 shrink">
              <div className="relative">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                  <Search className="h-4 w-4 text-neutral-500" />
                </div>
                <input
                  type="text"
                  className="block w-full border-b border-neutral-800 bg-transparent py-1.5 pl-9 pr-3 text-white placeholder:text-neutral-500 focus:border-blue-500 focus:outline-none sm:text-sm transition-colors"
                  placeholder="Search..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (onSearchStart && e.target.value.length > 0) {
                      onSearchStart();
                    }
                  }}
                />
              </div>
            </div>
          )}

          {user ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleProfileClick}
                className="text-neutral-300 hover:text-white transition-colors p-1.5 rounded-lg flex items-center gap-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                title="My Profile & Orders"
                aria-label="User Profile"
              >
                <User className="h-4 w-4 text-blue-400" aria-hidden="true" />
                <span className="hidden md:inline font-mono text-[11px]">Account</span>
              </button>
              <button
                type="button"
                onClick={handleLogOut}
                className="text-neutral-400 hover:text-red-400 transition-colors p-1.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                title="Log Out"
                aria-label="Log Out of your account"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleAuthClick}
              className="text-neutral-300 hover:text-white hover:bg-neutral-900 border border-neutral-800 px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
              title="Sign In / Register"
              aria-label="Sign In or Create Account"
            >
              <UserPlus className="h-4 w-4 text-blue-400" aria-hidden="true" />
              <span className="hidden sm:inline">Sign In</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleCartClick}
            aria-label={`Open shopping cart with ${cartCount} ${cartCount === 1 ? 'item' : 'items'}`}
            className="relative text-neutral-400 hover:text-white transition-colors p-1.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <ShoppingCart className="h-5 w-5" aria-hidden="true" />
            {cartCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-blue-600 text-[9px] font-bold text-white shadow-sm">
                {cartCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Mobile Nav & Search */}
      <div className="md:hidden flex flex-col px-4 pb-3.5 border-t border-neutral-900 bg-neutral-950">
        <div className="flex items-center gap-3 pt-2.5">
          {currentView === "profile" ? (
            <div className="flex-1 text-xs uppercase font-bold tracking-widest text-neutral-400 font-mono py-2">
              Profile Dashboard
            </div>
          ) : (
            <div className="relative flex-1">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                <Search className="h-4 w-4 text-neutral-500" />
              </div>
              <input
                type="text"
                aria-label="Search tech products"
                className="block w-full border border-neutral-800 rounded bg-neutral-900 py-2 pl-9 pr-3 text-white placeholder:text-neutral-500 focus:border-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:text-sm transition-colors"
                placeholder="Search..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (onSearchStart && e.target.value.length > 0) {
                    onSearchStart();
                  }
                }}
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            aria-label={isMobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={isMobileMenuOpen}
            className="bg-neutral-900 border border-neutral-800 p-2 rounded text-neutral-400 hover:text-white transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            {isMobileMenuOpen ? (
              <X className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Menu className="w-5 h-5" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Mobile Menu Content */}
        {isMobileMenuOpen && (
          <div className="mt-3 pt-3 border-t border-neutral-800 flex flex-col gap-4 animate-in slide-in-from-top-4 duration-300 relative z-50 bg-neutral-950 max-h-[calc(100vh-140px)] overflow-y-auto pb-4">
            <nav className="flex flex-col gap-1 text-[11px] font-bold tracking-widest uppercase text-neutral-400">
              <div className="flex flex-col">
                <button
                  onClick={() => {
                    setOpenDropdown(
                      openDropdown === "tech_m" ? null : "tech_m",
                    );
                    onSelectCategory("Tech");
                  }}
                  className={`w-full text-left py-3 px-3 hover:bg-neutral-900 transition-colors flex items-center justify-between bg-neutral-950 mt-1 rounded ${openDropdown === "tech_m" || selectedCategory === "Tech" ? "text-white" : ""}`}
                >
                  Tizzitech Store{" "}
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${openDropdown === "tech_m" ? "rotate-180" : ""}`}
                  />
                </button>
                {openDropdown === "tech_m" && (
                  <div className="bg-neutral-900/50 border-x border-b border-neutral-800 py-2 px-6 rounded-b">
                    <button
                      onClick={() => {
                        handleCategoryClick("Laptops");
                        setIsMobileMenuOpen(false);
                      }}
                      className="block w-full text-left py-2.5 hover:text-white text-neutral-300 transition-colors uppercase text-[10px] font-bold tracking-widest"
                    >
                      Laptops
                    </button>
                    <div className="h-px bg-neutral-800/50 w-full my-0.5"></div>
                    <button
                      onClick={() => {
                        handleCategoryClick("Phones");
                        setIsMobileMenuOpen(false);
                      }}
                      className="block w-full text-left py-2.5 hover:text-white text-neutral-300 transition-colors uppercase text-[10px] font-bold tracking-widest"
                    >
                      Phones
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-col">
                <button
                  onClick={() => {
                    setOpenDropdown(
                      openDropdown === "accessories_m" ? null : "accessories_m",
                    );
                    onSelectCategory("Accessories");
                  }}
                  className={`w-full text-left py-3 px-3 hover:bg-neutral-900 transition-colors flex items-center justify-between bg-neutral-950 mt-1 rounded ${openDropdown === "accessories_m" || selectedCategory === "Accessories" ? "text-white" : ""}`}
                >
                  Accessories{" "}
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${openDropdown === "accessories_m" ? "rotate-180" : ""}`}
                  />
                </button>
                {openDropdown === "accessories_m" && (
                  <div className="bg-neutral-900/50 border-x border-b border-neutral-800 py-3 px-6 rounded-b grid grid-cols-2 gap-x-4 gap-y-1">
                    <button
                      onClick={() => {
                        handleCategoryClick("Earpod");
                        setIsMobileMenuOpen(false);
                      }}
                      className="block w-full text-left py-2 hover:text-white text-neutral-300 transition-colors uppercase text-[10px] font-bold tracking-widest"
                    >
                      Earpods
                    </button>
                    <button
                      onClick={() => {
                        handleCategoryClick("Earpiece");
                        setIsMobileMenuOpen(false);
                      }}
                      className="block w-full text-left py-2 hover:text-white text-neutral-300 transition-colors uppercase text-[10px] font-bold tracking-widest"
                    >
                      Earpieces
                    </button>
                    <button
                      onClick={() => {
                        handleCategoryClick("Keyboards");
                        setIsMobileMenuOpen(false);
                      }}
                      className="block w-full text-left py-2 hover:text-white text-neutral-300 transition-colors uppercase text-[10px] font-bold tracking-widest"
                    >
                      Keyboards
                    </button>
                    <button
                      onClick={() => {
                        handleCategoryClick("Mouse");
                        setIsMobileMenuOpen(false);
                      }}
                      className="block w-full text-left py-2 hover:text-white text-neutral-300 transition-colors uppercase text-[10px] font-bold tracking-widest"
                    >
                      Mouse
                    </button>
                    <button
                      onClick={() => {
                        handleCategoryClick("Case Protector");
                        setIsMobileMenuOpen(false);
                      }}
                      className="block w-full text-left py-2 hover:text-white text-neutral-300 transition-colors uppercase text-[10px] font-bold tracking-widest leading-tight"
                    >
                      Pouch
                    </button>
                    <button
                      onClick={() => {
                        handleCategoryClick("Screen Guard");
                        setIsMobileMenuOpen(false);
                      }}
                      className="block w-full text-left py-2 hover:text-white text-neutral-300 transition-colors uppercase text-[10px] font-bold tracking-widest leading-tight"
                    >
                      Screen Guard
                    </button>
                    <button
                      onClick={() => {
                        handleCategoryClick("Chargers");
                        setIsMobileMenuOpen(false);
                      }}
                      className="block w-full text-left py-2 hover:text-white text-neutral-300 transition-colors uppercase text-[10px] font-bold tracking-widest"
                    >
                      Chargers
                    </button>
                  </div>
                )}
              </div>

              <button
                onClick={() => {
                  onOpenTechOfTheDay();
                  setOpenDropdown(null);
                  setIsMobileMenuOpen(false);
                }}
                className="w-full text-left py-3 px-3 hover:bg-neutral-900 hover:text-white rounded transition-colors bg-neutral-950 mt-1 text-blue-400"
              >
                Tech of the day
              </button>
              <button
                onClick={() => {
                  handleAboutClick();
                  setIsMobileMenuOpen(false);
                }}
                className="w-full text-left py-3 px-3 hover:bg-neutral-900 hover:text-white rounded transition-colors bg-neutral-950 mt-1"
              >
                About
              </button>
              <button
                onClick={() => {
                  handleTrackingClick();
                  setIsMobileMenuOpen(false);
                }}
                className="w-full text-left py-3 px-3 hover:bg-neutral-900 hover:text-white rounded transition-colors bg-neutral-950 mt-1 text-pink-500"
              >
                Track Order
              </button>

              {user ? (
                <>
                  <button
                    onClick={() => {
                      handleProfileClick();
                      setIsMobileMenuOpen(false);
                    }}
                    className="w-full text-left py-3 px-3 hover:bg-neutral-900 hover:text-white rounded transition-colors bg-neutral-950 mt-1 text-emerald-400"
                  >
                    Profile
                  </button>
                  <button
                    onClick={() => {
                      handleLogOut();
                      setIsMobileMenuOpen(false);
                    }}
                    className="w-full text-left py-3 px-3 hover:bg-neutral-900 hover:text-white rounded transition-colors bg-neutral-950 mt-1 text-red-500"
                  >
                    Log Out
                  </button>
                </>
              ) : (
                <button
                  onClick={() => {
                    handleAuthClick();
                    setIsMobileMenuOpen(false);
                  }}
                  className="w-full text-left py-3 px-3 hover:bg-neutral-900 hover:text-white rounded transition-colors bg-neutral-950 mt-1 text-emerald-400"
                >
                  Sign In / Register
                </button>
              )}
            </nav>
          </div>
        )}
        {/* End Mobile Menu Content */}
      </div>
    </header>
  );
}
