import React, { useState, useEffect, useCallback, useRef } from "react";
import { 
  Coins, 
  ShieldAlert, 
  User, 
  Users, 
  Search, 
  Award, 
  Package, 
  PlusCircle, 
  Key, 
  Copy, 
  Check, 
  X, 
  RefreshCw, 
  Zap, 
  Gift, 
  Compass, 
  Lock, 
  Globe 
} from "lucide-react";

// Structure interfaces matching the server
declare global {
  interface Window {
    YaGames?: any;
    ysdk?: any;
  }
}

interface InventoryItem {
  itemId: string;
  itemName: string;
  baseValue: number;
}

interface InvitedFriend {
  friendId: string;
  friendName: string;
  reward: number;
}

interface PlayerState {
  playerId: string;
  playerName: string;
  coins: number;
  clickUpgradeLevel: number;
  totalClicks: number;
  inventory: InventoryItem[];
  playerLevel: number;
  currentXp: number;
  totalChestsOpened: number;
  totalCoinsEarned: number;
  myReferralCode: string;
  invitedFriends: InvitedFriend[];
  usedReferralByMe: string | null;
  referralRewardsTotal: number;
  myClanId: string | null;
}

interface FriendProposal {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  toReferralCode: string;
  status: "pending" | "accepted" | "declined";
  timestamp: number;
}

interface Clan {
  clanId: string;
  name: string;
  icon: string;
  description: string;
  private: boolean;
  password?: string;
  leaderId: string;
  members: Array<{ playerId: string; name: string; level: number }>;
}

interface ClanProposal {
  id: string;
  clanId: string;
  clanName: string;
  playerId: string;
  playerName: string;
  playerLevel: number;
  status: "pending" | "accepted" | "declined";
  timestamp: number;
}

interface MarketListing {
  listingId: string;
  sellerId: string;
  sellerName: string;
  itemId: string;
  itemName: string;
  price: number;
}

interface Quest {
  id: string;
  type: "clicks" | "coins" | "chests";
  target: number;
  rewardCoins: number;
  rewardXp: number;
  description: string;
  current: number;
}

// Memory storage fallback to prevent DOMException inside restricted iframe cookies
const memoryStorage: Record<string, string> = {};
const safeStorage = {
  getItem: (key: string): string | null => {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return memoryStorage[key] || null;
    }
  },
  setItem: (key: string, value: string): void => {
    try {
      localStorage.setItem(key, value);
    } catch (e) {
      memoryStorage[key] = String(value);
    }
  },
  removeItem: (key: string): void => {
    try {
      localStorage.removeItem(key);
    } catch (e) {
      delete memoryStorage[key];
    }
  },
  clear: (): void => {
    try {
      localStorage.clear();
    } catch (e) {
      for (const prop in memoryStorage) {
        delete memoryStorage[prop];
      }
    }
  }
};

export default function App() {
  // Player state
  const [playerId, setPlayerId] = useState<string>("");
  const [player, setPlayer] = useState<PlayerState | null>(null);

  // Yandex Games state
  const [ysdk, setYsdk] = useState<any>(null);
  const [ysdkPlayer, setYsdkPlayer] = useState<any>(null);
  const [ysdkPhoto, setYsdkPhoto] = useState<string>("");
  const [isYsdkAuth, setIsYsdkAuth] = useState<boolean>(false);

  // Layout Tab selection
  const [activeTab, setActiveTab] = useState<string>("main");
  const [menuOpen, setMenuOpen] = useState<boolean>(false);

  // Search queries
  const [clanSearch, setClanSearch] = useState<string>("");
  const [ratingSearch, setRatingSearch] = useState<string>("");
  const [marketSearch, setMarketSearch] = useState<string>("");

  // Lists fetched from server
  const [clansList, setClansList] = useState<Clan[]>([]);
  const [myClanDetails, setMyClanDetails] = useState<Clan | null>(null);
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [marketListings, setMarketListings] = useState<MarketListing[]>([]);

  // Friend proposals (Point A & Point B flows)
  const [incomingInvites, setIncomingInvites] = useState<FriendProposal[]>([]);
  const [outgoingInvites, setOutgoingInvites] = useState<FriendProposal[]>([]);

  // Clan projects (Point A & Point B applications)
  const [incomingClanReqs, setIncomingClanReqs] = useState<ClanProposal[]>([]);
  const [outgoingClanReqs, setOutgoingClanReqs] = useState<ClanProposal[]>([]);

  // Form inputs
  const [friendCodeInput, setFriendCodeInput] = useState<string>("");
  const [regNameInput, setRegNameInput] = useState<string>("");
  const [shopItemPrices, setShopItemPrices] = useState<Record<string, number>>({});

  // Modals state
  const [showCreateClan, setShowCreateClan] = useState<boolean>(false);
  const [showJoinClan, setShowJoinClan] = useState<boolean>(false);
  const [targetJoinClan, setTargetJoinClan] = useState<Clan | null>(null);
  const [customConfirm, setCustomConfirm] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);
  
  // Create Clan form inputs
  const [clanIcon, setClanIcon] = useState<string>("🏰");
  const [clanNameInput, setClanNameInput] = useState<string>("");
  const [clanDescInput, setClanDescInput] = useState<string>("");
  const [clanIsPrivate, setClanIsPrivate] = useState<boolean>(false);
  const [clanPasswordInput, setClanPasswordInput] = useState<string>("");

  // Join Clan modal inputs
  const [joinClanIdField, setJoinClanIdField] = useState<string>("");
  const [joinClanPassField, setJoinClanPassField] = useState<string>("");

  // Quest in-game active template
  const [activeQuest, setActiveQuest] = useState<Quest | null>(null);

  // Notifications system
  const [notification, setNotification] = useState<{ msg: string; isGood: boolean; show: boolean }>({
    msg: "",
    isGood: true,
    show: false,
  });

  const saveDebounceTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Helper inside clicker: Toast notifier
  const showNotify = (msg: string, isGood: boolean = true) => {
    setNotification({ msg, isGood, show: true });
    setTimeout(() => {
      setNotification((prev) => (prev.msg === msg ? { ...prev, show: false } : prev));
    }, 2500);
  };

  // Yandex Games init and player loader
  const initYsdkPlayer = async (ysdkInstance: any) => {
    try {
      const playerInstance = await ysdkInstance.getPlayer({ scopes: true });
      setYsdkPlayer(playerInstance);
      setIsYsdkAuth(true);

      const photoUrl = playerInstance.getPhoto("medium") || "";
      setYsdkPhoto(photoUrl);

      const name = playerInstance.getName() || "";
      if (name) {
        setRegNameInput(name);
      }

      const yandexUid = playerInstance.getUniqueID();
      if (yandexUid) {
        setPlayerId(yandexUid);
        safeStorage.setItem("clickerPlayerId", yandexUid);
        loadPlayerFromServerWithYandex(yandexUid, playerInstance, name);
      }
    } catch (err) {
      console.log("Player not authenticated in Yandex Games yet", err);
      setIsYsdkAuth(false);
      
      // Fallback: Initialize with local storage ID
      let pId = safeStorage.getItem("clickerPlayerId");
      if (!pId) {
        pId = "p_" + Math.random().toString(36).substring(2, 12);
        safeStorage.setItem("clickerPlayerId", pId);
      }
      setPlayerId(pId);
      loadPlayerFromServer(pId);
    }
  };

  // 1. Initial configuration with robust async polling waiter for window.YaGames script load
  useEffect(() => {
    const initializeYandex = async () => {
      const waitForYaGames = () => {
        return new Promise<any>((resolve) => {
          if (window.YaGames) {
            resolve(window.YaGames);
            return;
          }
          let attempts = 0;
          const interval = setInterval(() => {
            attempts++;
            if (window.YaGames) {
              clearInterval(interval);
              resolve(window.YaGames);
            } else if (attempts >= 30) { // Keep polling/waiting for up to 3 seconds
              clearInterval(interval);
              resolve(null);
            }
          }, 100);
        });
      };

      const yaGamesInstance = await waitForYaGames();
      if (yaGamesInstance) {
        yaGamesInstance.init()
          .then((ysdkInstance: any) => {
            console.log("Yandex Games SDK success init", ysdkInstance);
            window.ysdk = ysdkInstance;
            setYsdk(ysdkInstance);
            initYsdkPlayer(ysdkInstance);
          })
          .catch((e: any) => {
            console.error("Yandex SDK failed:", e);
            fallbackLocalInit();
          });
      } else {
        console.warn("Yandex Games SDK not found after waiting. Loading fallback locally.");
        fallbackLocalInit();
      }
    };

    initializeYandex();
  }, []);

  const fallbackLocalInit = () => {
    let pId = safeStorage.getItem("clickerPlayerId");
    if (!pId) {
      pId = "p_" + Math.random().toString(36).substring(2, 12);
      safeStorage.setItem("clickerPlayerId", pId);
    }
    setPlayerId(pId);
    loadPlayerFromServer(pId);
  };

  const fetchMyClanDetails = async (clanId: string | null) => {
    if (!clanId) {
      setMyClanDetails(null);
      return;
    }
    try {
      const res = await fetch(`/api/clan/get?clanId=${clanId}`);
      if (res.ok) {
        const data = await res.json();
        setMyClanDetails(data);
      } else {
        setMyClanDetails(null);
      }
    } catch (e) {
      console.warn("Failed to fetch my clan details:", e);
    }
  };

  // 2. Fetch Player stats from server (Classic fallback)
  const loadPlayerFromServer = async (pid: string) => {
    try {
      const response = await fetch(`/api/load?playerId=${pid}`);
      if (response.ok) {
        const data: PlayerState = await response.json();
        setPlayer(data);
        setRegNameInput(data.playerName);
        fetchMyClanDetails(data.myClanId);

        // Restore activeQuest or generate initial
        const storedQuest = safeStorage.getItem(`quest_${pid}`);
        if (storedQuest) {
          try {
            setActiveQuest(JSON.parse(storedQuest));
          } catch (_) {
            generateAndSetQuest(data.playerLevel, pid);
          }
        } else {
          generateAndSetQuest(data.playerLevel, pid);
        }
      }
    } catch (e) {
      console.error("Failed to fetch player settings:", e);
    }
  };

  // 2b. Fetch and sync from both custom Express server and Yandex user storage
  const loadPlayerFromServerWithYandex = async (uid: string, playerInstance: any, nickname: string) => {
    try {
      // 1. Fetch from Express full-stack DB
      const res = await fetch(`/api/load?playerId=${uid}`);
      let serverState: PlayerState | null = null;
      if (res.ok) {
        serverState = await res.json();
      }

      // 2. Fetch from Yandex Cloud storage
      let yandexState: any = null;
      try {
        yandexState = await playerInstance.getData();
      } catch (err) {
        console.warn("Failed to catch data from Yandex cloud save:", err);
      }

      // Determine which state is the best to use
      let finalState: PlayerState;
      if (serverState && yandexState && Object.keys(yandexState).length > 0) {
        const serverCoins = serverState.coins || 0;
        const yandexCoins = yandexState.coins || 0;

        if (yandexCoins > serverCoins) {
          finalState = { ...serverState, ...yandexState };
          // Sync server
          await fetch("/api/save", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ playerId: uid, state: finalState }),
          });
        } else {
          finalState = serverState;
          // Sync Yandex
          await playerInstance.setData(finalState);
        }
      } else if (serverState) {
        finalState = serverState;
        if (yandexState) {
          await playerInstance.setData(finalState);
        }
      } else if (yandexState && Object.keys(yandexState).length > 0) {
        finalState = yandexState;
        // Sync server
        await fetch("/api/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ playerId: uid, state: finalState }),
        });
      } else {
        // Fallback standard create
        const response = await fetch(`/api/load?playerId=${uid}`);
        if (response.ok) {
          finalState = await response.json();
        } else {
          return;
        }
      }

      // If Yandex name differs, sync it
      if (nickname && (!finalState.playerName || finalState.playerName.startsWith("Игрок "))) {
        finalState.playerName = nickname;
        await fetch("/api/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ playerId: uid, state: finalState }),
        });
      }

      setPlayer(finalState);
      setRegNameInput(finalState.playerName);
      fetchMyClanDetails(finalState.myClanId);

      // Restore activeQuest
      const storedQuest = safeStorage.getItem(`quest_${uid}`);
      if (storedQuest) {
        try {
          setActiveQuest(JSON.parse(storedQuest));
        } catch (_) {
          generateAndSetQuest(finalState.playerLevel, uid);
        }
      } else {
        generateAndSetQuest(finalState.playerLevel, uid);
      }
    } catch (e) {
      console.error("Yandex integration sync error:", e);
    }
  };

  // 3. Save player stats to server with debouncing (and sync to Yandex)
  const savePlayerToServer = (updatedPlayerState: PlayerState) => {
    if (!playerId) return;

    if (saveDebounceTimeoutRef.current) {
      clearTimeout(saveDebounceTimeoutRef.current);
    }

    saveDebounceTimeoutRef.current = setTimeout(async () => {
      try {
        // 1. Express backend save
        await fetch("/api/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ playerId, state: updatedPlayerState }),
        });

        // 2. Yandex cloud save integration
        if (ysdkPlayer) {
          await ysdkPlayer.setData(updatedPlayerState);
          console.log("Successfully synched to Yandex Cloud!");
        }

        // 3. Leaderboards integration
        if (ysdk) {
          try {
            const lbs = await ysdk.getLeaderboards();
            await lbs.setLeaderboardScore("coins_leaderboard", Math.floor(updatedPlayerState.coins));
            await lbs.setLeaderboardScore("level_leaderboard", updatedPlayerState.playerLevel);
          } catch (e) {
            console.log("Failed to upload Leaderboard score:", e);
          }
        }
      } catch (err) {
        console.error("Error backing up player state:", err);
      }
    }, 500);
  };

  // 3b. Interactive ads and authorization handlers for Yandex SDK
  const authorizeInYandex = async () => {
    if (!ysdk) {
      showNotify("Яндекс SDK не загружен. Попробуйте обновить страницу.", false);
      return;
    }
    try {
      await ysdk.auth.openAuthDialog();
      initYsdkPlayer(ysdk);
      showNotify("Успешный вход через Яндекс!", true);
    } catch (err) {
      console.error("Yandex Auth dialog error:", err);
      showNotify("Вход отклонен игроком.", false);
    }
  };

  const showRewardedVideoAdCoins = () => {
    if (!ysdk) {
      showNotify("Яндекс реклама отсутствует (симуляция). Получено +300 🪙!", true);
      if (player) {
        const updated = {
          ...player,
          coins: player.coins + 300,
          totalCoinsEarned: player.totalCoinsEarned + 300,
        };
        setPlayer(updated);
        savePlayerToServer(updated);
      }
      return;
    }

    ysdk.adv.showRewardedVideo({
      callbacks: {
        onOpen: () => {
          console.log("Rewideo Ad Open");
        },
        onRewarded: () => {
          if (player) {
            const updated = {
              ...player,
              coins: player.coins + 350,
              totalCoinsEarned: player.totalCoinsEarned + 350,
            };
            setPlayer(updated);
            savePlayerToServer(updated);
            showNotify("Награда начислена: +350 🪙!", true);
          }
        },
        onClose: () => {
          console.log("Rewideo Ad closed");
        },
        onError: (err: any) => {
          console.error("RewardedVideo error:", err);
          showNotify("Ошибка при просмотре видеорекламы.", false);
        }
      }
    });
  };

  const showRewardedVideoAdChest = () => {
    if (!ysdk) {
      showNotify("Яндекс реклама отсутствует (симуляция). Выдан Золотой Сундук!", true);
      if (player) {
        const luckyChests = [
          { name: "👑 Корона Императора", val: 180 },
          { name: "🔮 Эпический Кристалл", val: 140 },
          { name: "🛡️ Легендарный Амулет", val: 160 }
        ];
        const item = luckyChests[Math.floor(Math.random() * luckyChests.length)];
        const updatedInv = [
          ...player.inventory,
          {
            itemId: `ad_chest_${Date.now()}`,
            itemName: item.name,
            baseValue: item.val,
          }
        ];
        const updated = {
          ...player,
          inventory: updatedInv,
        };
        setPlayer(updated);
        savePlayerToServer(updated);
      }
      return;
    }

    ysdk.adv.showRewardedVideo({
      callbacks: {
        onOpen: () => {},
        onRewarded: () => {
          if (player) {
            const luckyChests = [
              { name: "👑 Корона Императора", val: 240 },
              { name: "🔮 Эпический Кристалл", val: 180 },
              { name: "🛡️ Легендарный Амулет", val: 200 }
            ];
            const item = luckyChests[Math.floor(Math.random() * luckyChests.length)];
            const updatedInv = [
              ...player.inventory,
              {
                itemId: `ad_chest_${Date.now()}`,
                itemName: item.name,
                baseValue: item.val,
              }
            ];
            const updated = {
              ...player,
              inventory: updatedInv,
            };
            setPlayer(updated);
            savePlayerToServer(updated);
            showNotify(`Супер-награда из сундука получена: ${item.name}!`, true);
          }
        },
        onClose: () => {},
        onError: (err: any) => {
          console.error(err);
          showNotify("Видео реклама не смогла воспроизвестись", false);
        }
      }
    });
  };

  const showFullscreenAdBoost = () => {
    if (!ysdk) {
      showNotify("Показ межстраничной рекламы (Симуляция). Задание обновлено!", true);
      if (player) {
        generateAndSetQuest(player.playerLevel, player.playerId);
      }
      return;
    }

    ysdk.adv.showFullscreenAdv({
      callbacks: {
        onClose: (wasShown: boolean) => {
          if (player) {
            generateAndSetQuest(player.playerLevel, player.playerId);
            showNotify("Реклама завершена. Ваше задание было успешно обновлено!", true);
          }
        },
        onError: (err: any) => {
          console.error(err);
          showNotify("Не удалось запустить рекламу", false);
        }
      }
    });
  };

  // Helper: setup random active quests
  const generateAndSetQuest = (level: number, pid: string) => {
    const types: Array<"clicks" | "coins" | "chests"> = ["clicks", "coins", "chests"];
    const type = types[Math.floor(Math.random() * types.length)];
    let target = 20;
    let rewardCoins = 80 + level * 15;
    let rewardXp = 40 + level * 8;

    if (type === "clicks") {
      target = Math.max(15, 20 + Math.floor(level * 2.5));
    } else if (type === "coins") {
      target = Math.max(150, 120 + level * 40);
      rewardCoins = 100 + level * 18;
      rewardXp = 45 + level * 9;
    } else {
      target = Math.max(2, 1 + Math.floor(level / 2));
      rewardCoins = 120 + level * 20;
      rewardXp = 60 + level * 10;
    }

    const description = 
      type === "clicks" 
        ? `Сделайте ${target} кликов` 
        : type === "coins" 
          ? `Заработайте ${target} монет` 
          : `Откройте ${target} сундуков`;

    const newQuest: Quest = {
      id: Date.now() + "_" + type,
      type,
      target,
      rewardCoins,
      rewardXp,
      description,
      current: 0,
    };

    setActiveQuest(newQuest);
    safeStorage.setItem(`quest_${pid}`, JSON.stringify(newQuest));
  };

  // Trigger quest count increase
  const checkQuestProgress = (type: "clicks" | "coins" | "chests", countAdded: number, currentCoinsTotal?: number) => {
    if (!activeQuest || !player) return;

    if (activeQuest.type === type) {
      let progress = activeQuest.current;
      if (type === "clicks") {
        progress = Math.min(activeQuest.current + countAdded, activeQuest.target);
      } else if (type === "chests") {
        progress = Math.min(activeQuest.current + countAdded, activeQuest.target);
      } else if (type === "coins" && currentCoinsTotal !== undefined) {
        progress = Math.min(currentCoinsTotal, activeQuest.target);
      }

      const updatedQuest = { ...activeQuest, current: progress };
      setActiveQuest(updatedQuest);
      safeStorage.setItem(`quest_${player.playerId}`, JSON.stringify(updatedQuest));

      if (progress >= activeQuest.target) {
        completeActiveQuest(updatedQuest);
      }
    }
  };

  const completeActiveQuest = (completedQuest: Quest) => {
    if (!player) return;

    const collectedCoins = completedQuest.rewardCoins;
    const collectedXp = completedQuest.rewardXp;

    const newCoins = player.coins + collectedCoins;
    let newXp = player.currentXp + collectedXp;
    let newLevel = player.playerLevel;
    let xpLimit = 100 + (newLevel - 1) * 35;

    let leveledUpFlag = false;

    while (newXp >= xpLimit) {
      newXp -= xpLimit;
      newLevel += 1;
      xpLimit = 100 + (newLevel - 1) * 35;
      leveledUpFlag = true;
    }

    let updatedInventory = [...player.inventory];
    if (leveledUpFlag) {
      const dropItems = ["🌟 Звездный осколок", "⚡ Молния", "🔮 Кристалл", "🍀 Клевер", "🛡️ Амулет"];
      const randomDrop = dropItems[Math.floor(Math.random() * dropItems.length)] + ` (ур.${newLevel})`;
      const baseValue = 60 + newLevel * 4;
      updatedInventory.push({
        itemId: `lvl_${Date.now()}`,
        itemName: randomDrop,
        baseValue,
      });
      showNotify(`🎁 УРОВЕНЬ ПОВЫШЕН! Новый предмет: ${randomDrop}`, true);
    }

    const updatedState: PlayerState = {
      ...player,
      coins: newCoins,
      playerLevel: newLevel,
      currentXp: newXp,
      inventory: updatedInventory,
      totalCoinsEarned: player.totalCoinsEarned + collectedCoins,
    };

    setPlayer(updatedState);
    savePlayerToServer(updatedState);
    showNotify(`Задание выполнено! +${collectedCoins}🪙 +${collectedXp}✨`, true);

    generateAndSetQuest(newLevel, player.playerId);
  };

  // 4. Periodically reload proposals, clan applicants, market list and global leaderboard
  const reloadDynamicData = useCallback(async () => {
    if (!playerId) return;

    try {
      // Fetch friend proposals (Point A & Point B logic)
      const resFriend = await fetch(`/api/friend/proposals?playerId=${playerId}`);
      if (resFriend.ok) {
        const friendData = await resFriend.json();
        setIncomingInvites(friendData.incoming);
        setOutgoingInvites(friendData.outgoing);
      }

      // Fetch clans and check leader proposal applications
      const resClanProp = await fetch(`/api/clan/proposals?playerId=${playerId}`);
      if (resClanProp.ok) {
        const clanPropData = await resClanProp.json();
        setIncomingClanReqs(clanPropData.incoming);
        setOutgoingClanReqs(clanPropData.outgoing);
      }

      // Quick fetch player status to check if clan membership changed on server side
      const resPlayer = await fetch(`/api/load?playerId=${playerId}`);
      if (resPlayer.ok) {
        const freshPlayer: PlayerState = await resPlayer.json();
        fetchMyClanDetails(freshPlayer.myClanId);
        setPlayer((prev) => {
          if (!prev) return freshPlayer;
          // Merge coin changes or membership updates seamlessly
          return {
            ...prev,
            myClanId: freshPlayer.myClanId,
            invitedFriends: freshPlayer.invitedFriends,
            usedReferralByMe: freshPlayer.usedReferralByMe,
            referralRewardsTotal: freshPlayer.referralRewardsTotal,
            // Only update coins of server if we didn't just spend some, or sync completely
            coins: Math.max(prev.coins, freshPlayer.coins),
            totalCoinsEarned: Math.max(prev.totalCoinsEarned, freshPlayer.totalCoinsEarned),
          };
        });
      }
    } catch (e) {
      console.warn("Background refresh temporarily skipped:", e);
    }
  }, [playerId]);

  useEffect(() => {
    if (playerId) {
      reloadDynamicData();
      const intervalSec = setInterval(reloadDynamicData, 4000);
      return () => clearInterval(intervalSec);
    }
  }, [playerId, reloadDynamicData]);

  // Load specific tab data when selected
  useEffect(() => {
    if (activeTab === "clans") {
      fetchClansList(clanSearch);
    } else if (activeTab === "rating") {
      fetchLeaderboard(ratingSearch);
    } else if (activeTab === "market") {
      fetchMarketListings(marketSearch);
    }
  }, [activeTab, clanSearch, ratingSearch, marketSearch]);

  // 5. Fetch Lists with search integrated!
  const fetchClansList = async (searchStr: string) => {
    try {
      const res = await fetch(`/api/clan/list?search=${encodeURIComponent(searchStr)}`);
      if (res.ok) {
        const list = await res.json();
        setClansList(list);
      }
    } catch (e) {
      console.error("Error loading clans:", e);
    }
  };

  const fetchLeaderboard = async (searchStr: string) => {
    try {
      const res = await fetch(`/api/leaderboard?search=${encodeURIComponent(searchStr)}`);
      if (res.ok) {
        const list = await res.json();
        setLeaderboard(list);
      }
    } catch (e) {
      console.error("Error loading rating:", e);
    }
  };

  const fetchMarketListings = async (searchStr: string) => {
    try {
      const res = await fetch(`/api/market/list?search=${encodeURIComponent(searchStr)}`);
      if (res.ok) {
        const list = await res.json();
        setMarketListings(list);
      }
    } catch (e) {
      console.error("Error loading P2P market:", e);
    }
  };

  // 6. Interaction events
  const handleMainClick = () => {
    if (!player) return;

    const clickPower = 1 + player.clickUpgradeLevel;
    const newCoins = player.coins + clickPower;
    const totalClicksInc = player.totalClicks + 1;
    const totalEarnedInc = player.totalCoinsEarned + clickPower;

    const updated = {
      ...player,
      coins: newCoins,
      totalClicks: totalClicksInc,
      totalCoinsEarned: totalEarnedInc,
    };

    setPlayer(updated);
    savePlayerToServer(updated);

    // Audio or feedback
    showNotify(`+${clickPower}🪙`, true);

    // Update quest click counts
    checkQuestProgress("clicks", 1);
    checkQuestProgress("coins", clickPower, totalEarnedInc);
  };

  const buyClickUpgrade = () => {
    if (!player) return;
    const upgradeCost = 50 + player.clickUpgradeLevel * 30;

    if (player.coins < upgradeCost) {
      showNotify(`Не хватает монет! Нужно: ${upgradeCost} 🪙`, false);
      return;
    }

    const updated = {
      ...player,
      coins: player.coins - upgradeCost,
      clickUpgradeLevel: player.clickUpgradeLevel + 1,
    };

    setPlayer(updated);
    savePlayerToServer(updated);
    showNotify(`Сила клика увеличена до ${1 + updated.clickUpgradeLevel}!`, true);
  };

  const openChest = () => {
    if (!player) return;
    const chestCost = 50;

    if (player.coins < chestCost) {
      showNotify("Нужно 50 монет", false);
      return;
    }

    const drops = [
      { name: "💎 Алмаз", val: 35 },
      { name: "🔮 Кристалл", val: 70 },
      { name: "⚙️ Шестерня", val: 45 },
      { name: "🍀 Клевер", val: 25 },
      { name: "✨ Эссенция", val: 90 },
    ];
    const drop = drops[Math.floor(Math.random() * drops.length)];

    const updatedInventory = [
      ...player.inventory,
      {
        itemId: `ch_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        itemName: drop.name,
        baseValue: drop.val,
      },
    ];

    const updated = {
      ...player,
      coins: player.coins - chestCost,
      inventory: updatedInventory,
      totalChestsOpened: player.totalChestsOpened + 1,
    };

    setPlayer(updated);
    savePlayerToServer(updated);
    showNotify(`🎁 Из сундука выпало: ${drop.name}!`, true);

    checkQuestProgress("chests", 1);
  };

  const resetGameAndWipe = () => {
    if (!player) return;
    setCustomConfirm({
      isOpen: true,
      title: "Сбросить игровой прогресс",
      message: "Вы действительно хотите полностью стереть ваш игровой прогресс (монеты, уровень, инвентарь и клан)? Всё будет удалено безвозвратно!",
      onConfirm: async () => {
        setCustomConfirm(null);
        try {
          const response = await fetch("/api/reset", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ playerId: player.playerId }),
          });
          if (response.ok) {
            safeStorage.clear();
            showNotify("Весь прогресс успешно сброшен!", true);
            setTimeout(() => {
              location.reload();
            }, 1000);
          } else {
            showNotify("Не удалось очистить прогресс на сервере", false);
          }
        } catch (e) {
          showNotify("Ошибка сети при сбросе игры", false);
        }
      }
    });
  };

  // P2P market: sell items from inventory to database list
  const sellInventoryItem = async (item: InventoryItem, index: number) => {
    if (!player) return;
    const sellPrice = shopItemPrices[`inv_${index}`] || item.baseValue;

    if (isNaN(sellPrice) || sellPrice <= 0) {
      showNotify("Пожалуйста, введите корректную цену выше 0", false);
      return;
    }

    try {
      const response = await fetch("/api/market/sell", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sellerId: player.playerId,
          itemId: item.itemId,
          itemName: item.itemName,
          price: sellPrice,
        }),
      });

      if (response.ok) {
        const freshStateInv = [...player.inventory];
        freshStateInv.splice(index, 1);

        const updated = {
          ...player,
          inventory: freshStateInv,
        };

        setPlayer(updated);
        savePlayerToServer(updated);

        showNotify(`Товар "${item.itemName}" выставлен за ${sellPrice} 🪙`, true);
        fetchMarketListings(marketSearch);
      } else {
        const errorMsg = await response.json();
        showNotify(errorMsg.error || "Ошибка публикации предмета", false);
      }
    } catch (e) {
      showNotify("Не удалось связаться с сервером", false);
    }
  };

  // P2P market: buy item listed by someone else
  const purchaseMarketItem = async (listing: MarketListing) => {
    if (!player) return;

    if (player.coins < listing.price) {
      showNotify(`Недостаточно монет! Нужно: ${listing.price} 🪙`, false);
      return;
    }

    try {
      const response = await fetch("/api/market/buy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId: listing.listingId,
          buyerId: player.playerId,
        }),
      });

      if (response.ok) {
        // Redownload state from server with updated coins and inventory
        showNotify(`Куплен ${listing.itemName} за ${listing.price} 🪙!`, true);
        loadPlayerFromServer(player.playerId);
        fetchMarketListings(marketSearch);
      } else {
        const err = await response.json();
        showNotify(err.error || "Не удалось совершить покупку", false);
      }
    } catch (e) {
      showNotify("Не удалось связаться с сервером", false);
    }
  };

  // --- Point A: submitting referral friend code ---
  const submitReferralCodeVal = async () => {
    if (!player || !friendCodeInput.trim()) {
      showNotify("Пожалуйста, введите код", false);
      return;
    }

    const cleanInput = friendCodeInput.trim().toUpperCase();

    if (cleanInput === player.myReferralCode) {
      showNotify("Вы не можете ввести свой собственный код", false);
      return;
    }

    try {
      const response = await fetch("/api/friend/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromId: player.playerId,
          fromName: player.playerName,
          toCode: cleanInput,
        }),
      });

      if (response.ok) {
        showNotify("Код отправлен! Ожидайте подтверждения от игрока (Точка А)", true);
        setFriendCodeInput("");
        reloadDynamicData();
      } else {
        const err = await response.json();
        showNotify(err.error || "Не удалось отправить код", false);
      }
    } catch (e) {
      showNotify("Ошибка сети при отправке реферального кода", false);
    }
  };

  // --- Point B: Friend Respond flow with Check or Cross ---
  const respondToFriendInvite = async (proposalId: string, actionType: "accept" | "decline") => {
    if (!player) return;

    try {
      const response = await fetch("/api/friend/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          proposalId,
          playerId: player.playerId,
          response: actionType,
        }),
      });

      if (response.ok) {
        const resJSON = await response.json();
        if (actionType === "accept") {
          showNotify(`Вам зачислено +${resJSON.rewardB} 🪙 за подтверждение друга!`, true);
        } else {
          showNotify("Приглашение отклонено", true);
        }
        loadPlayerFromServer(player.playerId);
        reloadDynamicData();
      } else {
        const err = await response.json();
        showNotify(err.error || "Ошибка ответа на приглашение", false);
      }
    } catch (e) {
      showNotify("Ошибка соединения при ответе на код", false);
    }
  };

  // Clans layout features
  const createNewClanConfirm = async () => {
    if (!player) return;
    if (!clanNameInput.trim()) {
      showNotify("Введите название клана", false);
      return;
    }

    try {
      const response = await fetch("/api/clan/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leaderId: player.playerId,
          name: clanNameInput.trim(),
          icon: clanIcon || "🏰",
          description: clanDescInput.trim() || "Эпический клан",
          isPrivate: clanIsPrivate,
          password: clanPasswordInput,
        }),
      });

      if (response.ok) {
        const resData = await response.json();
        showNotify(`Клан "${resData.clan.name}" успешно создан!`, true);
        
        // Reset creating inputs
        setClanNameInput("");
        setClanDescInput("");
        setClanIcon("🏰");
        setClanIsPrivate(false);
        setClanPasswordInput("");
        setShowCreateClan(false);

        setMyClanDetails(resData.clan);
        loadPlayerFromServer(player.playerId);
        fetchClansList(clanSearch);
      } else {
        const err = await response.json();
        showNotify(err.error || "Не удалось создать клан", false);
      }
    } catch (e) {
      showNotify("Ошибка сети при создании клана", false);
    }
  };

  // Join request - Point A applies
  const sendClanRequestApply = async (clanId: string, optionalPasswordLine?: string) => {
    if (!player) return;

    try {
      const response = await fetch("/api/clan/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clanId,
          playerId: player.playerId,
          password: optionalPasswordLine,
        }),
      });

      if (response.ok) {
        showNotify("Заявка успешно отправлена! Ожидайте одобрения лидера (Точка А)", true);
        setShowJoinClan(false);
        setJoinClanPassField("");
        setTargetJoinClan(null);
        reloadDynamicData();
      } else {
        const err = await response.json();
        showNotify(err.error || "Не удалось отправить заявку", false);
      }
    } catch (e) {
      showNotify("Ошибка соединения при вступлении в Клан", false);
    }
  };

  // Respond - Clan Leader accepts (Point B checkmark) or declines (Point B cross)
  const respondToClanReq = async (proposalId: string, actionType: "accept" | "decline") => {
    if (!player) return;

    try {
      const response = await fetch("/api/clan/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          proposalId,
          leaderId: player.playerId,
          response: actionType,
        }),
      });

      if (response.ok) {
        showNotify(actionType === "accept" ? "Заявка принята! Участник добавлен." : "Заявка отклонена.", true);
        reloadDynamicData();
        fetchClansList(clanSearch);
      } else {
        const err = await response.json();
        showNotify(err.error || "Ошибка решения по заявке", false);
      }
    } catch (e) {
      showNotify("Ошибка сохранения решения по клану на сервере", false);
    }
  };

  // Leave active clan or dismantling if boss
  const leaveActiveClanBtn = () => {
    if (!player || !player.myClanId) return;

    const myClan = myClanDetails || clansList.find((c) => c.clanId === player.myClanId);
    const isLeader = myClan && myClan.leaderId === player.playerId;
    const title = isLeader ? "Распустить клан" : "Покинуть клан";
    const msg = isLeader 
      ? "Внимание: так как вы создатель клана, распущение полностью удалит его и исключит всех участников! Вы уверены?" 
      : "Вы действительно хотите выйти из этого клана?";

    setCustomConfirm({
      isOpen: true,
      title,
      message: msg,
      onConfirm: async () => {
        setCustomConfirm(null);
        try {
          const response = await fetch("/api/clan/leave", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ playerId: player.playerId }),
          });

          if (response.ok) {
            showNotify(isLeader ? "Клан успешно распущен!" : "Клан успешно покинут!", true);
            setMyClanDetails(null);
            setPlayer((prev) => {
              if (!prev) return null;
              return {
                ...prev,
                myClanId: null
              };
            });
            loadPlayerFromServer(player.playerId);
            fetchClansList(clanSearch);
          } else {
            showNotify("Не удалось выйти из клана", false);
          }
        } catch (e) {
          showNotify("Ошибка сети при выходе из клана", false);
        }
      }
    });
  };

  // Update profile name
  const saveProfileSettings = async () => {
    if (!player) return;
    if (!regNameInput.trim()) {
      showNotify("Введите непустое имя", false);
      return;
    }

    const updated = {
      ...player,
      playerName: regNameInput.trim(),
    };

    setPlayer(updated);
    savePlayerToServer(updated);
    showNotify(`Имя успешно обновлено: "${regNameInput.trim()}"!`, true);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    showNotify("Копировано в буфер!", true);
  };

  // Render variables helper
  const clickPower = player ? 1 + player.clickUpgradeLevel : 1;
  const upgradeCost = player ? 50 + player.clickUpgradeLevel * 30 : 50;

  // Render Active Quest details
  const renderQuestSection = () => {
    if (!activeQuest) return null;
    const completionPercent = Math.min((activeQuest.current / activeQuest.target) * 100, 100);

    return (
      <div className="active-quest bg-[#1e2a3fcc] border border-[#ffc285] rounded-[1.8rem] p-4 mt-4 shadow-md">
        <div className="flex justify-between items-center mb-2">
          <strong className="text-amber-400">📜 ЗАДАНИЕ</strong>
          <span className="text-yellow-300 font-bold text-sm bg-blue-900/50 py-1 px-3 rounded-full">
            🏆 +{activeQuest.rewardCoins}🪙 +{activeQuest.rewardXp}✨
          </span>
        </div>
        <div className="text-[#f0f0f0] font-[500] my-1">{activeQuest.description}</div>
        <div className="quest-progress bg-[#2a2e3f] rounded-full h-5 overflow-hidden my-2 shadow-inner">
          <div 
            className="quest-progress-fill bg-gradient-to-r from-orange-400 to-yellow-300 h-full transition-all duration-300"
            style={{ width: `${completionPercent}%` }}
          />
        </div>
        <div className="text-right font-mono font-bold text-yellow-300 text-sm">
          {activeQuest.current} / {activeQuest.target}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen py-10 w-full flex flex-col items-center justify-center relative">
      
      {/* Floating Header Actions Button */}
      <button 
        className="menu-btn hover:scale-105 active:scale-95" 
        id="menuToggle"
        onClick={() => setMenuOpen(!menuOpen)}
      >
        ☰
      </button>

      {/* Floating Menu Drawer */}
      <div className={`menu-panel ${menuOpen ? "show" : ""} flex flex-col gap-3 p-5`}>
        <div className="text-[#ffd966] text-xl font-bold border-b border-[#ffb347]/30 pb-3 mb-2 flex items-center gap-2">
          <span>⚙️</span> Навигация
        </div>
        <div 
          className={`menu-item ${activeTab === "main" ? "bg-amber-500 text-gray-900 border-amber-600" : ""}`}
          onClick={() => { setActiveTab("main"); setMenuOpen(false); }}
        >
          🏠 Кликер
        </div>
        <div 
          className={`menu-item ${activeTab === "inventory" ? "bg-amber-500 text-gray-900 border-amber-600" : ""}`}
          onClick={() => { setActiveTab("inventory"); setMenuOpen(false); }}
        >
          🎒 Инвентарь
        </div>
        <div 
          className={`menu-item ${activeTab === "market" ? "bg-amber-500 text-gray-900 border-amber-600" : ""}`}
          onClick={() => { setActiveTab("market"); setMenuOpen(false); }}
        >
          🏪 Биржа P2P
        </div>
        <div 
          className={`menu-item ${activeTab === "friends" ? "bg-amber-500 text-gray-900 border-amber-600" : ""}`}
          onClick={() => { setActiveTab("friends"); setMenuOpen(false); }}
        >
          👥 Друзья
        </div>
        <div 
          className={`menu-item ${activeTab === "rating" ? "bg-amber-500 text-gray-900 border-amber-600" : ""}`}
          onClick={() => { setActiveTab("rating"); setMenuOpen(false); }}
        >
          🏆 Рейтинг
        </div>
        <div 
          className={`menu-item ${activeTab === "clans" ? "bg-amber-500 text-gray-900 border-amber-600" : ""}`}
          onClick={() => { setActiveTab("clans"); setMenuOpen(false); }}
        >
          ⚔️ Кланы
        </div>
        <div 
          className={`menu-item ${activeTab === "profile" ? "bg-amber-500 text-gray-900 border-amber-600" : ""}`}
          onClick={() => { setActiveTab("profile"); setMenuOpen(false); }}
        >
          👤 Профиль
        </div>
      </div>

      {/* Menu Overlay screen */}
      {menuOpen && (
        <div 
          className="menu-overlay" 
          style={{ display: "block" }} 
          onClick={() => setMenuOpen(false)} 
        />
      )}

      {/* Main Game Container block representation matching template */}
      <div className="game-container min-h-[500px]" id="app">
        
        {/* Top Statistics panel */}
        <div className="stats-bar shadow-xl">
          <div className="stat-card">
            <span className="stat-label flex items-center gap-1 text-amber-100">
              <Coins className="w-4 h-4 text-amber-400" /> МОНЕТЫ
            </span>
            <span className="stat-value">{player ? Math.floor(player.coins) : 0}</span>
          </div>
          <div className="stat-card">
            <span className="stat-label flex items-center gap-1 text-cyan-200">
              <Zap className="w-4 h-4 text-cyan-400" /> КЛИК
            </span>
            <span className="stat-value">{player ? 1 + player.clickUpgradeLevel : 1}</span>
          </div>
          <div className="stat-card">
            <span className="stat-label flex items-center gap-1 text-emerald-200">
              <Package className="w-4 h-4 text-emerald-400" /> ПРЕДМЕТЫ
            </span>
            <span className="stat-value">{player ? player.inventory.length : 0}</span>
          </div>
          <div className="stat-card">
            <span className="stat-label flex items-center gap-1 text-purple-200">
              <Award className="w-4 h-4 text-purple-400" /> УРОВЕНЬ
            </span>
            <span className="stat-value">{player ? player.playerLevel : 1}</span>
          </div>
          <div className="stat-card">
            <span className="stat-label flex items-center gap-1 text-pink-200">✨ ОПЫТ</span>
            <span className="stat-value">{player ? player.currentXp : 0}</span>
            <span className="text-[#ffea9e] font-mono text-xs">
              / {player ? 100 + (player.playerLevel - 1) * 35 : 100}
            </span>
          </div>
        </div>

        {/* 1. Main clicker screen / tab */}
        {activeTab === "main" && (
          <div className="tab-pane active-pane">
            <div className="click-zone">
              <div 
                className="click-btn" 
                id="clickButton"
                onClick={handleMainClick}
              >
                <div className="click-icon">⚡👆</div>
              </div>
              <div className="click-power-badge text-amber-300 font-bold font-mono text-lg" id="clickPowerBadge">
                💥 Сила клика: {clickPower}
              </div>
              
              <button 
                id="openChestBtn"
                onClick={openChest}
                className="hover:bg-amber-600 transition-all font-bold text-white bg-[#ab8e54] border-none py-3 px-8 rounded-full mt-4 cursor-pointer flex items-center gap-2 mx-auto shadow-md"
              >
                🎁 Открыть сундук (50 🪙)
              </button>
            </div>

            {/* Injected active quest progress bar view */}
            {renderQuestSection()}

            {/* YANDEX SDK ADV & BONUSES SECTION */}
            <div className="bg-[#152033cc] border border-[#ffca28]/35 rounded-[1.8rem] p-5 mt-4 shadow-lg text-center">
              <strong className="text-yellow-400 text-base flex justify-center items-center gap-1.5 mb-3">
                🎮 БОНУСЫ И ЯНДЕКС РЕКЛАМА
              </strong>
              <p className="text-gray-300 text-xs mb-4 leading-relaxed">
                Посмотрите короткую рекламу от Яндекса, чтобы мгновенно получить ценные игровые бонусы!
              </p>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="bg-[#1f2b44] p-3 rounded-2xl border border-blue-900/40 flex flex-col justify-between items-center text-center">
                  <div className="text-2xl">🪙</div>
                  <strong className="text-yellow-105 text-xs mt-1">Куча Монет</strong>
                  <span className="text-yellow-400 font-mono text-xs font-bold my-1 flex items-center justify-center gap-0.5">
                    +350 🪙
                  </span>
                  <button 
                    onClick={showRewardedVideoAdCoins}
                    className="w-full btn-action py-1.5 text-xs font-bold cursor-pointer transition-all hover:brightness-110"
                  >
                    Смотреть
                  </button>
                </div>

                <div className="bg-[#1f2b44] p-3 rounded-2xl border border-blue-900/40 flex flex-col justify-between items-center text-center">
                  <div className="text-2xl">🎁</div>
                  <strong className="text-emerald-105 text-xs mt-1">Супер Сундук</strong>
                  <span className="text-emerald-400 text-xs font-bold my-1">
                    VIP Артефакт
                  </span>
                  <button 
                    onClick={showRewardedVideoAdChest}
                    className="w-full btn-action py-1.5 text-xs font-bold cursor-pointer transition-all hover:brightness-110"
                  >
                    Смотреть
                  </button>
                </div>

                <div className="bg-[#1f2b44] p-3 rounded-2xl border border-blue-900/40 flex flex-col justify-between items-center text-center">
                  <div className="text-2xl">🔮</div>
                  <strong className="text-cyan-105 text-xs mt-1">Смена Задания</strong>
                  <span className="text-cyan-405 text-xs font-bold my-1">
                    Новый квест
                  </span>
                  <button 
                    onClick={showFullscreenAdBoost}
                    className="w-full btn-action py-1.5 text-xs font-bold cursor-pointer transition-all hover:brightness-110"
                  >
                    Смотреть
                  </button>
                </div>
              </div>
            </div>

            {/* Upgrades panel section */}
            <div>
              <div className="section-title">⚙️ Улучшения</div>
              <div id="shopContainer">
                <div className="item-card flex items-center justify-between shadow-md">
                  <div>
                    <h4 className="font-bold text-amber-200 text-lg">🔨 Улучшение клика +1</h4>
                    <div className="text-yellow-400 font-bold font-mono mt-1">💰 {upgradeCost} 🪙</div>
                  </div>
                  <button 
                    className="btn-action hover:opacity-90 px-6 py-2" 
                    id="buyUpgradeBtn"
                    onClick={buyClickUpgrade}
                  >
                    Купить
                  </button>
                </div>
              </div>
            </div>

            {/* Reset button element */}
            <button 
              className="reset-btn hover:bg-orange-950 hover:text-white transition-all text-xs opacity-60 font-mono mt-6 flex gap-2 items-center mx-auto" 
              id="resetGameBtn"
              onClick={resetGameAndWipe}
            >
              🔄 СБРОСИТЬ ВСЮ ИГРУ
            </button>
          </div>
        )}

        {/* 2. Inventory section */}
        {activeTab === "inventory" && (
          <div className="tab-pane active-pane">
            <div className="flex justify-between items-center mb-4">
              <div className="section-title">🎒 Ваш инвентарь</div>
              <button 
                className="btn-action flex items-center gap-1 py-1 text-sm text-yellow-100 border border-yellow-500/20"
                onClick={() => player && loadPlayerFromServer(player.playerId)}
              >
                <RefreshCw className="w-3 h-3" /> Обновить
              </button>
            </div>

            <div id="inventoryList" className="flex flex-col gap-2">
              {!player || player.inventory.length === 0 ? (
                <div className="text-gray-400 text-center py-8">
                  Нет предметов. Откройте сундук во вкладке "Кликер"!
                </div>
              ) : (
                player.inventory.map((item, idx) => (
                  <div className="item-card flex justify-between items-center flex-wrap gap-3 shadow-md" key={item.itemId}>
                    <div>
                      <strong className="text-yellow-200">{item.itemName}</strong> 
                      <span className="text-gray-400 text-sm ml-2">(Базовая цена: 💰 {item.baseValue})</span>
                    </div>
                    
                    <div className="flex items-center gap-2">
                      <label className="text-xs text-gray-300 font-mono">Цена:</label>
                      <input 
                        type="number" 
                        placeholder={String(item.baseValue)}
                        className="w-24 text-center text-sm py-1 font-mono"
                        id={`priceInv_${idx}`}
                        value={shopItemPrices[`inv_${idx}`] !== undefined ? shopItemPrices[`inv_${idx}`] : item.baseValue}
                        onChange={(e) => {
                          const val = Math.max(1, parseInt(e.target.value) || 0);
                          setShopItemPrices({
                            ...shopItemPrices,
                            [`inv_${idx}`]: val
                          });
                        }}
                      />
                      <button 
                        className="btn-action py-1 px-4 text-xs font-bold"
                        onClick={() => sellInventoryItem(item, idx)}
                      >
                        Выставить на P2P
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 3. Market / Birzha tab */}
        {activeTab === "market" && (
          <div className="tab-pane active-pane">
            <div className="flex justify-between items-center mb-2">
              <div className="section-title">🏪 Биржа P2P торговли</div>
              <button 
                className="btn-action flex items-center gap-1 py-1 text-sm text-yellow-100"
                onClick={() => fetchMarketListings(marketSearch)}
              >
                <RefreshCw className="w-3 h-3" /> Обновить
              </button>
            </div>

            {/* NEW ADD: Search for P2P market listings */}
            <div className="mb-4 relative">
              <span className="absolute left-3 top-3.5 text-gray-400">
                <Search className="w-4 h-4" />
              </span>
              <input 
                type="text" 
                placeholder="🔍 Поиск товаров на бирже..."
                className="w-full pl-9 pr-4 py-2.5 text-base"
                value={marketSearch}
                onChange={(e) => setMarketSearch(e.target.value)}
              />
            </div>

            <div id="marketList" className="flex flex-col gap-2">
              {marketListings.length === 0 ? (
                <div className="text-gray-400 text-center py-6">
                  Нет подходящих объявлений на бирже. Выставьте свои предметы на продажу!
                </div>
              ) : (
                marketListings.map((listing) => (
                  <div className="market-item flex justify-between items-center flex-wrap gap-2 shadow-md" key={listing.listingId}>
                    <div>
                      <strong className="text-amber-200">{listing.itemName}</strong>
                      <div className="text-xs text-gray-400 font-mono mt-1">Продавец: {listing.sellerName || "Игрок"}</div>
                      <div className="text-yellow-400 font-bold font-mono mt-1">💰 {listing.price} 🪙</div>
                    </div>
                    {listing.sellerId === playerId ? (
                      <span className="text-amber-400 font-mono text-sm border border-amber-400/20 py-1.5 px-3 rounded-full bg-amber-500/10">
                        Ваше объявление
                      </span>
                    ) : (
                      <button 
                        className="btn-action buy py-2 px-6"
                        onClick={() => purchaseMarketItem(listing)}
                      >
                        Купить
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 4. Friends Referrals module */}
        {activeTab === "friends" && (
          <div className="tab-pane active-pane">
            <div className="section-title">👥 Друзья & Реферальная система</div>
            
            {/* Enter referrers panel */}
            <div className="profile-box shadow-md">
              <div className="mb-4">
                <div className="text-gray-300 text-sm mb-1">Ваш персональный реферальный код:</div>
                <div className="font-mono bg-[#0f0f1a] p-3 rounded-xl border border-amber-500/20 flex justify-between items-center select-all">
                  <span className="text-yellow-300 font-bold tracking-widest text-lg">
                    {player ? player.myReferralCode : "ЗАГРУЗКА..."}
                  </span>
                  <button 
                    id="copyCodeBtn" 
                    className="btn-action bg-amber-600/30 text-amber-200 border border-amber-500/30 p-1.5 rounded-lg flex items-center justify-center cursor-pointer hover:bg-amber-600/60"
                    onClick={() => player && copyToClipboard(player.myReferralCode)}
                    title="Копировать реферальный код"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {!player?.usedReferralByMe ? (
                <div className="mt-4 border-t border-gray-700/50 pt-4 flex flex-col gap-2">
                  <div className="text-gray-300 text-sm">Ввести код друга:</div>
                  <div className="flex gap-2">
                    <input 
                      type="text" 
                      placeholder="Например: P99AA" 
                      className="flex-1 uppercase font-mono tracking-widest text-center"
                      value={friendCodeInput}
                      onChange={(e) => setFriendCodeInput(e.target.value)}
                    />
                    <button 
                      id="activateFriendCodeBtn" 
                      className="btn-action px-6"
                      onClick={submitReferralCodeVal}
                    >
                      Активировать
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-green-400 font-medium text-sm flex items-center gap-1.5 bg-green-500/10 border border-green-500/25 p-2 rounded-xl mt-4">
                  <Check className="w-4 h-4" /> Код успешно введён: Вы активировали код друга!
                </div>
              )}
            </div>

            {/* POINT B: Incoming invites confirmation (Confirm check, decline cross) */}
            <div className="mt-4">
              <h3 className="section-title text-emerald-300 flex items-center gap-1">
                📥 Входящие приглашения (Точка Б)
              </h3>
              {incomingInvites.length === 0 ? (
                <div className="text-gray-400 text-xs px-2 py-1">Нет входящих ожидающих приглашений.</div>
              ) : (
                incomingInvites.map((invite) => (
                  <div key={invite.id} className="friend-card flex items-center justify-between bg-green-950/20 border border-green-500/40 rounded-xl p-3 shadow-md">
                    <div>
                      <strong className="text-emerald-200 text-sm">{invite.fromName}</strong> 
                      <span className="text-gray-400 text-xs ml-1 font-mono">({invite.toReferralCode})</span>
                      <div className="text-gray-300 text-xs mt-0.5">Ввёл ваш реферальный код! Подтвердите, чтобы получить монеты.</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button 
                        className="bg-green-600 hover:bg-green-500 text-white p-2 rounded-full cursor-pointer flex items-center justify-center shadow"
                        onClick={() => respondToFriendInvite(invite.id, "accept")}
                        title="Подтвердить ✔️"
                      >
                        <Check className="w-4.5 h-4.5" />
                      </button>
                      <button 
                        className="bg-red-600 hover:bg-red-500 text-white p-2 rounded-full cursor-pointer flex items-center justify-center shadow"
                        onClick={() => respondToFriendInvite(invite.id, "decline")}
                        title="Отклонить ✖️"
                      >
                        <X className="w-4.5 h-4.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* POINT A: Outgoing is tracking ("Waiting" label is shown on screen) */}
            <div className="mt-4">
              <h3 className="section-title text-orange-300">
                📤 Отправленные коды (Точка А)
              </h3>
              {outgoingInvites.length === 0 ? (
                <div className="text-gray-400 text-xs px-2 py-1">Вы ещё не отправляли коды друзьям.</div>
              ) : (
                outgoingInvites.map((invite) => (
                  <div key={invite.id} className="friend-card flex items-center justify-between bg-orange-950/20 border border-orange-500/30 rounded-xl p-3">
                    <div>
                      <span className="text-yellow-100 text-sm">Код игрока: </span>
                      <strong className="text-yellow-300 text-sm">{invite.toName}</strong>
                    </div>
                    <div className="text-sm font-semibold flex items-center gap-1.5 rounded-full bg-amber-500/10 border border-amber-500/30 py-1 px-3 text-amber-300 font-mono">
                      <RefreshCw className="w-3 h-3 animate-spin" /> Ожидание (Point A)
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* My accepted friends ledger */}
            <div className="mt-6">
              <h3 className="section-title text-amber-200">
                👥 Успешно приглашенные друзья ({player?.invitedFriends.length || 0})
              </h3>
              <div id="friendsList" className="flex flex-col gap-2">
                {!player || player.invitedFriends.length === 0 ? (
                  <div className="text-xs text-center text-gray-500 py-3">Здесь будут отображаться подтвержденные друзья.</div>
                ) : (
                  player.invitedFriends.map((f, i) => (
                    <div className="friend-card flex justify-between items-center bg-[#131722]/50" key={i}>
                      <span className="text-yellow-200">{f.friendName}</span>
                      <span className="text-green-400 font-mono">Получено: +{f.reward} 🪙</span>
                    </div>
                  ))
                )}
              </div>
            </div>

          </div>
        )}

        {/* 5. Leaders List / Rating tab */}
        {activeTab === "rating" && (
          <div className="tab-pane active-pane">
            <div className="flex justify-between items-center mb-2">
              <div className="section-title">🏆 Рейтинг игроков</div>
              <button 
                className="btn-action flex items-center gap-1 py-1 text-sm text-yellow-100"
                onClick={() => fetchLeaderboard(ratingSearch)}
              >
                <RefreshCw className="w-3 h-3" /> Обновить
              </button>
            </div>

            {/* NEW ADD: Search for rating table */}
            <div className="mb-4 relative">
              <span className="absolute left-3 top-3.5 text-gray-400">
                <Search className="w-4 h-4" />
              </span>
              <input 
                type="text" 
                placeholder="🔍 Поиск игроков по имени..."
                className="w-full pl-9 pr-4 py-2.5 text-base"
                value={ratingSearch}
                onChange={(e) => setRatingSearch(e.target.value)}
              />
            </div>

            <table className="rank-table shadow-lg rounded-xl overflow-hidden">
              <thead>
                <tr className="bg-[#111625] text-amber-300">
                  <th className="rounded-tl-2xl">#</th>
                  <th>Игрок</th>
                  <th>Уровень</th>
                  <th className="rounded-tr-2xl">Монеты</th>
                </tr>
              </thead>
              <tbody id="rankTbody">
                {leaderboard.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="text-center text-gray-400 py-6">
                      Никого не найдено
                    </td>
                  </tr>
                ) : (
                  leaderboard.map((item, index) => (
                    <tr 
                      className={`hover:bg-[#1f2638] ${item.playerId === playerId ? "bg-amber-500/20 border-l-4 border-amber-500 font-bold" : ""}`}
                      key={item.playerId}
                    >
                      <td>{index + 1}</td>
                      <td>{item.name}</td>
                      <td className="text-cyan-300">🎯 {item.level}</td>
                      <td className="text-yellow-400 font-mono">🪙 {item.coins}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* 6. Clans with short ID system */}
        {activeTab === "clans" && (
          <div className="tab-pane active-pane">
            
            {/* Header controls inside menu page */}
            <div className="flex justify-between items-center flex-wrap gap-2 mb-4">
              <div className="section-title">⚔️ Кланы</div>
              <div className="flex gap-2">
                <button 
                  id="createClanModalBtn" 
                  className="btn-action plus flex items-center gap-1"
                  onClick={() => setShowCreateClan(true)}
                >
                  <PlusCircle className="w-4.5 h-4.5" /> Создать клан
                </button>
                <button 
                  id="joinClanModalBtn" 
                  className="btn-action border border-amber-400 bg-amber-500/10 text-amber-200"
                  onClick={() => {
                    setJoinClanIdField("");
                    setJoinClanPassField("");
                    setShowJoinClan(true);
                  }}
                >
                  🔑 Вступить по ID
                </button>
              </div>
            </div>

            {/* Active player Clan stats card details */}
            <div id="myClanInfo" className="mb-6">
              {!player?.myClanId ? (
                <div className="profile-box text-center shadow-md bg-[#131826]">
                  Вы пока не состоите в клане. Создайте свой собственный (короткий 6-символьный ID генерируется автоматически) или вступите в уже существующий!
                </div>
              ) : (
                (() => {
                  const activeClan = myClanDetails || clansList.find((c) => c.clanId === player.myClanId);
                  if (!activeClan) {
                    return (
                      <div className="text-center p-4 bg-black/20 rounded-xl border border-gray-700/50 text-gray-400">
                        🔄 Загрузка деталей вашего клана...
                      </div>
                    );
                  }
                  const isLeader = activeClan.leaderId === playerId;

                  return (
                    <div className="clan-card shadow-lg bg-gradient-to-r from-blue-950/20 to-indigo-900/10 border-[#ffd966] relative">
                      <div className="flex justify-between items-start flex-wrap gap-2 mb-2">
                        <div className="flex items-center gap-3">
                          <span className="text-4xl">{activeClan.icon}</span> 
                          <div>
                            <strong className="text-xl text-[#ffea9e]">{activeClan.name}</strong>
                            <div className="text-xs text-gray-400">Тип: {activeClan.private ? "🔒 Приватный (нужен пароль)" : "🌍 Открытый"}</div>
                          </div>
                        </div>

                        <button 
                          className="reset-btn text-xs hover:bg-[#aa3a3a] hover:text-white"
                          onClick={leaveActiveClanBtn}
                        >
                          {isLeader ? "🗑️ Распустить клан" : "🚪 Покинуть клан"}
                        </button>
                      </div>

                      <div className="my-3 font-mono text-sm bg-black/40 p-2.5 rounded-xl border border-gray-700/50">
                        <strong>ID клана (6 символов):</strong>{" "}
                        <span className="clan-id select-all bg-[#08080f]/90 py-1 px-3 ml-2 rounded-lg border border-yellow-500/15">
                          {activeClan.clanId}{" "}
                          <button 
                            className="copy-id-btn hover:text-white"
                            onClick={() => copyToClipboard(activeClan.clanId)}
                            title="Копировать ID"
                          >
                            <Copy className="w-3.5 h-3.5 inline ml-1" />
                          </button>
                        </span>
                      </div>

                      <div className="text-gray-300 text-sm mb-4 italic">
                        "{activeClan.description}"
                      </div>

                      {/* Clan members statistics section */}
                      <div className="border-t border-gray-700/50 pt-3">
                        <div className="text-amber-200 font-bold text-sm mb-2 flex items-center gap-1.5">
                          <Users className="w-4 h-4 text-amber-300" /> Участники ({activeClan.members.length}):
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          {activeClan.members.map((m) => (
                            <div className="bg-[#111420] p-1.5 px-3 rounded-lg flex justify-between items-center" key={m.playerId}>
                              <span className="text-amber-100/90 font-medium">{m.name}</span>
                              <span className="text-purple-300">Ур. {m.level}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* POINT B: Clan Joining requests (Displays only for clan leader) */}
                      {isLeader && (
                        <div className="border-t border-yellow-500/20 mt-4 pt-3">
                          <h4 className="text-sm font-bold text-emerald-300 flex items-center gap-1">
                            📥 Заявки в ваш Клан (Точка Б)
                          </h4>
                          {incomingClanReqs.length === 0 ? (
                            <div className="text-gray-400 text-xs mt-1.5">Нет ожидающих заявок.</div>
                          ) : (
                            incomingClanReqs.map((req) => (
                              <div key={req.id} className="mt-2 text-xs bg-green-950/20 border border-green-500/20 rounded-xl p-2.5 flex justify-between items-center flex-wrap gap-2">
                                <div>
                                  <strong className="text-emerald-100">{req.playerName}</strong> 
                                  <span className="text-purple-300 ml-1.5">Ур. {req.playerLevel}</span>
                                </div>
                                <div className="flex gap-1.5">
                                  <button 
                                    className="bg-green-600 hover:bg-green-500 text-white p-1 px-2 text-xs rounded-full cursor-pointer flex items-center"
                                    onClick={() => respondToClanReq(req.id, "accept")}
                                    title="Принять"
                                  >
                                    <Check className="w-4 h-4 inline" /> Одобрить
                                  </button>
                                  <button 
                                    className="bg-red-600 hover:bg-red-500 text-white p-1 px-2 text-xs rounded-full cursor-pointer flex items-center"
                                    onClick={() => respondToClanReq(req.id, "decline")}
                                    title=" Decline"
                                  >
                                    <X className="w-4 h-4 inline" /> Отклонить
                                  </button>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      )}

                    </div>
                  );
                })()
              )}
            </div>

            {/* POINT A: applicant's submitted requests waiting list */}
            {outgoingClanReqs.length > 0 && (
              <div className="mb-6 p-3 bg-orange-950/10 border border-orange-500/20 rounded-2xl">
                <h4 className="text-[#ff9033] text-sm font-bold mb-2 flex items-center gap-1">
                  📤 Ваши поданные заявки в кланы (Точка А)
                </h4>
                <div className="flex flex-col gap-2">
                  {outgoingClanReqs.map((req) => (
                    <div key={req.id} className="text-xs flex justify-between items-center py-1.5 px-3 bg-[#1e1e2d] rounded-lg">
                      <span className="text-[#fad0aa]">Заявка в Клан: <strong>{req.clanName}</strong></span>
                      <span className="text-amber-400 font-mono font-semibold flex items-center gap-1 bg-amber-500/10 py-1 px-3.5 rounded-full border border-amber-500/20">
                        <RefreshCw className="w-2.5 h-2.5 animate-spin" /> Ожидание (Point A)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Dynamic Clans search list filter input */}
            <div className="mb-4 relative">
              <span className="absolute left-3 top-3.5 text-gray-400">
                <Search className="w-4 h-4" />
              </span>
              <input 
                type="text" 
                placeholder="🔍 Поиск кланов по названию, ID или описанию..."
                className="w-full pl-9 pr-4 py-2.5 text-base"
                value={clanSearch}
                onChange={(e) => setClanSearch(e.target.value)}
              />
            </div>

            {/* List and Leaderboard of all Clans */}
            <div className="section-title">🏆 Рейтинг и список Кланов</div>
            <table className="rank-table shadow-lg rounded-2xl overflow-hidden mb-8">
              <thead>
                <tr className="bg-[#111625] text-amber-300">
                  <th>#</th>
                  <th>Клан</th>
                  <th>Участники</th>
                  <th>Детали</th>
                </tr>
              </thead>
              <tbody>
                {clansList.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="text-center text-gray-400 py-6">
                      Кланов не найдено
                    </td>
                  </tr>
                ) : (
                  clansList.map((c, i) => (
                    <tr className="hover:bg-[#1a2033]" key={c.clanId}>
                      <td className="font-mono">{i + 1}</td>
                      <td>
                        <span className="text-xl mr-1.5">{c.icon}</span>{" "}
                        <strong className="text-yellow-100">{c.name}</strong>
                        <div className="text-xs text-gray-400 italic mt-0.5 truncate max-w-xs">{c.description}</div>
                      </td>
                      <td className="font-mono font-semibold">{c.members.length}</td>
                      <td>
                        {player?.myClanId === c.clanId ? (
                          <span className="bg-emerald-500/20 text-emerald-300 text-xs py-1 px-2.5 rounded-full font-bold">
                            Вы в клане
                          </span>
                        ) : player?.myClanId ? (
                          <span className="text-gray-500 text-xs">Лимит (1 клан)</span>
                        ) : (
                          <button 
                            className="btn-action text-xs font-bold py-1 px-3"
                            onClick={() => {
                              if (c.private) {
                                setTargetJoinClan(c);
                                setJoinClanIdField(c.clanId);
                                setShowJoinClan(true);
                              } else {
                                sendClanRequestApply(c.clanId);
                              }
                            }}
                          >
                            Подать заявку
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

          </div>
        )}

        {/* 7. Profile modification and Registration page */}
        {activeTab === "profile" && (
          <div className="tab-pane active-pane">
            <div id="profileContent">
              <div className="section-title">👤 Регистрация / Профиль</div>
              <div className="profile-box shadow-lg">
                
                {/* Yandex Games User Dashboard Integration */}
                <div className="bg-[#0e1726] border border-[#ffca28]/20 p-4 rounded-2xl mb-4 text-center">
                  {isYsdkAuth ? (
                    <div className="flex flex-col items-center">
                      {ysdkPhoto ? (
                        <img 
                          src={ysdkPhoto} 
                          alt="Yandex Avatar" 
                          referrerPolicy="no-referrer" 
                          className="w-16 h-16 rounded-full border-2 border-yellow-400 mb-2 shadow"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-full bg-yellow-500/10 border border-yellow-400 flex items-center justify-center text-2xl font-bold text-yellow-400 mb-2">
                          🎮
                        </div>
                      )}
                      <div className="text-emerald-400 font-bold text-sm bg-emerald-500/10 py-1 px-3.5 rounded-full border border-emerald-500/25 inline-flex items-center gap-1.5 mb-1">
                        <span className="w-2 h-2 rounded-full bg-emerald-405 animate-pulse"></span>
                        Связь с Яндекс Играми Активна
                      </div>
                      <div className="text-gray-300 font-mono text-xs mt-1">
                        Никнейм в Яндексе: <span className="text-yellow-300 font-bold">{regNameInput}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center py-2">
                      <div className="w-12 h-12 rounded-full bg-gray-500/10 border border-gray-600/30 flex items-center justify-center text-2xl mb-2">
                        👤
                      </div>
                      <div className="text-gray-400 font-medium text-xs mb-3">
                        Режим гостя (для сохранения прогресса в облако войдите в сеть)
                      </div>
                      <button 
                        onClick={authorizeInYandex}
                        className="btn-action bg-[#fbc02d] text-gray-900 border-none font-bold py-1.5 px-6 rounded-xl hover:bg-[#fdd835] active:scale-97 cursor-pointer text-xs flex items-center gap-1 shadow-md"
                      >
                        🔑 Войти через Яндекс Игры
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-sm font-bold text-[#ffea9e] flex items-center gap-1">
                    <User className="w-4.5 h-4.5 text-yellow-400" /> Ваше игровое имя:
                  </label>
                  <input 
                    type="text" 
                    id="regNameInput" 
                    className="mt-1"
                    value={regNameInput}
                    onChange={(e) => setRegNameInput(e.target.value)}
                  />
                  <button 
                    id="registerBtn" 
                    className="btn-action hover:opacity-95 font-bold py-2 mt-2"
                    onClick={saveProfileSettings}
                  >
                    ✅ Зарегистрироваться / Обновить
                  </button>
                </div>

                <div className="border-t border-gray-700/50 mt-4 pt-3 flex flex-col gap-1.5 text-sm font-mono">
                  <div>
                    <span className="text-gray-400">ID игрока:</span>{" "}
                    <span className="text-[#ffd966] select-all">{playerId}</span>
                  </div>
                  <div>
                    <span className="text-gray-400">Друзей приглашено:</span>{" "}
                    <span className="text-[#ffd966]">{player?.invitedFriends.length || 0}</span>
                  </div>
                  <div>
                    <span className="text-gray-400">Монет за приглашения (Point A):</span>{" "}
                    <span className="text-[#ffd966]">{player?.referralRewardsTotal || 0} 🪙</span>
                  </div>
                </div>
              </div>

              <div className="section-title">📜 О системе</div>
              <div className="bg-[#0f1622] border border-gray-800 rounded-3xl p-4 text-sm text-gray-300 leading-relaxed">
                ✨ <strong>Простая регистрация:</strong> введите имя и нажмите кнопку обновления.
                <br /><br />
                ⚔️ <strong>Кланы:</strong> Оснащены ультра-коротким 6-значным ID. Копируйте его кнопкой 📋, пересылайте друзьям и подавайте заявки легко! Лидеры клана получают Point B запросы с галочкой/крестиком.
                <br /><br />
                🤝 <strong>Рефералы Точка А/Б:</strong> При вводе реферального кода друга (Точка А), у вас он отображается в списке ожидания. У вашего друга на Точке Б появляется запрос на подтверждение с галочкой ✔️ и крестиком ✖️. После подтверждения оба получают монеты!
              </div>

            </div>
          </div>
        )}

      </div>

      {/* Dynamic float global status Notification alert toaster */}
      {notification.show && (
        <div 
          className="notification transition-all duration-300 transform translate-y-0"
          style={{ 
            opacity: 1, 
            backgroundColor: notification.isGood ? "#1f3a1fdd" : "#3a2828dd",
            borderColor: notification.isGood ? "#ffd700" : "#d32f2f",
            color: notification.isGood ? "#d4ffae" : "#ffcdd2"
          }}
        >
          {notification.isGood ? "✅ " : "⚠️ "} {notification.msg}
        </div>
      )}

      {/* Modal - Create Clan */}
      {showCreateClan && (
        <div className="modal" id="clanModal">
          <div className="modal-content relative shadow-2xl">
            <button 
              className="absolute top-4 right-4 bg-transparent border-none text-[#ffb347] hover:text-white cursor-pointer text-2xl font-bold font-mono"
              onClick={() => setShowCreateClan(false)}
            >
              &times;
            </button>
            <h3 className="text-xl font-bold text-[#ffea9e] mb-4 flex items-center gap-1.5 pb-2 border-b border-[#ffb347]/30">
              🏰 Создать клан
            </h3>
            
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <label className="text-xs text-amber-200">Значок/Эмодзи клана:</label>
                <input 
                  type="text" 
                  className="w-16 text-center text-xl py-1.5"
                  maxLength={4} 
                  value={clanIcon}
                  onChange={(e) => setClanIcon(e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs text-amber-200">Название клана:</label>
                <input 
                  type="text" 
                  placeholder="Например: Волки"
                  className="w-full text-base py-1.5"
                  maxLength={20}
                  value={clanNameInput}
                  onChange={(e) => setClanNameInput(e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs text-amber-200">Описание:</label>
                <textarea 
                  rows={2} 
                  placeholder="Опишите девиз или правила вашего клана..."
                  className="w-full text-sm rounded-xl py-1.5 bg-[#2a2e42] border border-[#ffb347]"
                  value={clanDescInput}
                  onChange={(e) => setClanDescInput(e.target.value)}
                />
              </div>

              <div className="flex items-center gap-3 bg-black/20 p-2 rounded-xl mt-1">
                <span className="text-xs text-amber-200">🔒 Приватный клан (вступление с паролем):</span>
                <label className="toggle-switch">
                  <input 
                    type="checkbox" 
                    checked={clanIsPrivate}
                    onChange={(e) => setClanIsPrivate(e.target.checked)}
                  />
                  <span className="slider"></span>
                </label>
              </div>

              {clanIsPrivate && (
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-amber-200">Пароль клана для вступления:</label>
                  <input 
                    type="password" 
                    placeholder="Придумайте пароль"
                    className="w-full text-sm font-mono py-1.5"
                    value={clanPasswordInput}
                    onChange={(e) => setClanPasswordInput(e.target.value)}
                  />
                </div>
              )}

              <button 
                id="confirmCreateClan" 
                className="btn-action font-bold py-2.5 mt-2"
                onClick={createNewClanConfirm}
              >
                Создать клан
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal - Join Clan with ID & password input validation */}
      {showJoinClan && (
        <div className="modal" id="joinClanModal">
          <div className="modal-content relative shadow-2xl">
            <button 
              className="absolute top-4 right-4 bg-transparent border-none text-[#ffb347] hover:text-white cursor-pointer text-2xl font-bold font-mono"
              onClick={() => {
                setShowJoinClan(false);
                setTargetJoinClan(null);
                setJoinClanPassField("");
              }}
            >
              &times;
            </button>
            <h3 className="text-xl font-bold text-[#ffea9e] mb-4 pb-2 border-b border-[#ffb347]/30 flex items-center gap-1.5">
              🔑 {targetJoinClan ? `Подать заявку в "${targetJoinClan.name}"` : "Вступить по ID клана"}
            </h3>

            <div className="flex flex-col gap-4">
              {!targetJoinClan && (
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-amber-200">ID клана (6 символов):</label>
                  <input 
                    type="text" 
                    placeholder="Например: 3F8K2A"
                    className="w-full uppercase font-mono py-1.5 text-center tracking-widest text-lg"
                    maxLength={6}
                    value={joinClanIdField}
                    onChange={(e) => setJoinClanIdField(e.target.value.toUpperCase())}
                  />
                </div>
              )}

              {(targetJoinClan?.private || (!targetJoinClan && joinClanIdField.length === 6)) && (
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-amber-200 flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5 text-orange-400" /> Пароль клана (если приватный):
                  </label>
                  <input 
                    type="password" 
                    placeholder="Пароль"
                    className="w-full font-mono py-1.5 text-center text-sm"
                    value={joinClanPassField}
                    onChange={(e) => setJoinClanPassField(e.target.value)}
                  />
                </div>
              )}

              <button 
                id="confirmJoinClan" 
                className="btn-action font-bold py-2.5 mt-2"
                onClick={() => {
                  const targetId = targetJoinClan ? targetJoinClan.clanId : joinClanIdField.trim().toUpperCase();
                  if (!targetId) {
                    showNotify("Введите ID клана", false);
                    return;
                  }
                  sendClanRequestApply(targetId, joinClanPassField);
                }}
              >
                Отправить заявку
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Confirmation Modal */}
      {customConfirm?.isOpen && (
        <div className="modal" style={{ zIndex: 9999 }}>
          <div className="modal-content relative shadow-2xl border border-rose-500/30 max-w-sm">
            <h3 className="text-xl font-bold text-amber-200 mb-4 pb-2 border-b border-amber-500/20 flex items-center gap-2">
              ⚠️ {customConfirm.title}
            </h3>
            <p className="text-sm text-gray-300 leading-relaxed mb-6">
              {customConfirm.message}
            </p>
            <div className="flex gap-3 justify-end">
              <button 
                className="reset-btn text-xs font-mono py-2 px-4 hover:bg-gray-800"
                onClick={() => setCustomConfirm(null)}
              >
                Отмена
              </button>
              <button 
                className="btn-action font-bold py-2 px-5 text-sm font-sans"
                onClick={customConfirm.onConfirm}
              >
                Да, продолжить
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
