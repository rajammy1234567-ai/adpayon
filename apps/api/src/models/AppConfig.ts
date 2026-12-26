import { Schema, model, Document } from 'mongoose';

export interface ISupportDetails {
  whatsappNumber: string;
  email: string;
  businessEmail: string;
  timings: string;
  officeAddress: string;
}

export interface IFeatureFlags {
  socialMediaEnabled: boolean;
  businessPromotionEnabled: boolean;
  academyEnabled: boolean;
  marketingMaterialsEnabled: boolean;
  financialCatalogueEnabled: boolean;
  liveMeetingsDownlineHostEnabled: boolean;
  scanDirectEnabled: boolean;
}

export interface IAboutUsSectionItem {
  key: string;
  title: string;
  description: string;
}

export interface IAboutUsLocaleContent {
  tagline: string;
  overview: string;
  mission: string;
  payoutDisclosure: string;
  sections: IAboutUsSectionItem[];
}

export interface IAboutUsContent {
  en: IAboutUsLocaleContent;
  hi: IAboutUsLocaleContent;
}

export const DEFAULT_ABOUT_US_CONTENT: IAboutUsContent = {
  en: {
    tagline: 'Verified Digital Tasks, Learning & Community Rewards',
    overview:
      'ADPAYON is a structured digital engagement platform where users complete verified tasks, explore partner offers, learn practical digital skills, and track transparent points and eligible earnings.',
    mission:
      'Our mission is to provide a compliant, transparent digital participation platform with clear verification rules, Admin-governed rewards, and reliable user support.',
    payoutDisclosure:
      'Promotional ADPAYON Points and eligible cash earnings are tracked separately. Any future INR or USD withdrawals remain subject to KYC verification, Admin-configured limits, and authorized payout provider activation.',
    sections: [
      {
        key: 'social_media',
        title: 'Social Media Department',
        description:
          'Complete Admin-published social media tasks, submit screenshot and post-link proofs directly without linking social accounts, and build daily streaks and badges.',
      },
      {
        key: 'business_promotion',
        title: 'Business Promotion',
        description:
          'Businesses can enroll for Admin verification, receive an official Sponsor ID, and manage funded promotional campaigns and tasks.',
      },
      {
        key: 'live_meetings',
        title: 'Live Meetings & Training',
        description:
          'Join official ADPAYON training sessions and downline team calls via verified manual Zoom or Google Meet links, with attendance code verification and Top Attender badges.',
      },
      {
        key: 'academy',
        title: 'ADPAYON Academy',
        description:
          'Watch structured video lessons, read guides, complete quizzes, and track learning progress and course certificates.',
      },
      {
        key: 'marketing_materials',
        title: 'Marketing Materials',
        description:
          'Access Admin-approved promotional posters, training videos, downloadable PDFs, and personalized referral QR sharing tools.',
      },
      {
        key: 'shopping_offers',
        title: 'Shopping & Offers',
        description:
          'Browse verified partner offers, curated news/videos, and partner shopping previews with transparent verification rules.',
      },
      {
        key: 'daily_attendance',
        title: 'Daily Attendance',
        description:
          'Check in once per IST calendar day across a 7-day cycle to earn Admin-configured promotional attendance points logged in Wallet History.',
      },
      {
        key: 'referral_network',
        title: '8-Level Referral Network',
        description:
          'Build a genuine team across up to 8 referral levels (Level 1 direct and Levels 2-8 indirect). Applicable eligibility and promotional rewards are strictly Admin-configured.',
      },
      {
        key: 'help_support',
        title: 'Help & Support',
        description:
          'Raise support tickets in-app or contact our verified support desk via WhatsApp and email during working hours.',
      },
    ],
  },
  hi: {
    tagline: 'सत्यापित डिजिटल टास्क, लर्निंग और कम्युनिटी रिवॉर्ड्स',
    overview:
      'ADPAYON एक पारदर्शी डिजिटल एंगेजमेंट प्लेटफॉर्म है जहाँ उपयोगकर्ता सत्यापित टास्क पूरे कर सकते हैं, डिजिटल कौशल सीख सकते हैं और अपने पॉइंट्स व पात्र कमाई को ट्रैक कर सकते हैं।',
    mission:
      'हमारा उद्देश्य पारदर्शी वेरिफिकेशन नियमों, एडमिन-नियंत्रित रिवॉर्ड सिस्टम और भरोसेमंद सपोर्ट के साथ एक सुरक्षित डिजिटल प्लेटफॉर्म प्रदान करना है।',
    payoutDisclosure:
      'प्रमोशनल ADPAYON पॉइंट्स और पात्र कैश बैलेंस अलग-अलग ट्रैक किए जाते हैं। भविष्य की INR या USD निकासी KYC सत्यापन, एडमिन सीमाओं और अधिकृत पेआउट प्रोवाइडर सक्रिय होने के अधीन है।',
    sections: [
      {
        key: 'social_media',
        title: 'सोशल मीडिया विभाग',
        description:
          'सोशल अकाउंट लिंक किए बिना एडमिन-प्रकाशित टास्क पूरे करें, सीधे स्क्रीनशॉट व पोस्ट लिंक प्रूफ जमा करें और डेली स्ट्रीक व बैज हासिल करें।',
      },
      {
        key: 'business_promotion',
        title: 'बिजनेस प्रमोशन',
        description:
          'व्यवसाय एडमिन सत्यापन के लिए नामांकन कर सकते हैं, आधिकारिक स्पॉन्सर आईडी प्राप्त कर सकते हैं और अपने प्रमोशनल कैंपेन प्रबंधित कर सकते हैं।',
      },
      {
        key: 'live_meetings',
        title: 'लाइव मीटिंग्स और ट्रेनिंग',
        description:
          'आधिकारिक ADPAYON ट्रेनिंग और डाउनलाइन टीम मीटिंग्स (मैन्युअल Zoom या Google Meet लिंक) में भाग लें और अटेंडेंस कोड से Top Attender बैज पाएं।',
      },
      {
        key: 'academy',
        title: 'ADPAYON अकादमी',
        description:
          'वीडियो पाठ देखें, गाइड पढ़ें, क्विज़ पूरा करें और अपनी लर्निंग प्रगति व सर्टिफिकेट ट्रैक करें।',
      },
      {
        key: 'marketing_materials',
        title: 'मार्केटिंग मटेरियल',
        description:
          'एडमिन द्वारा स्वीकृत पोस्टर, ट्रेनिंग वीडियो, डाउनलोड करने योग्य PDF और रेफरल QR शेयरिंग टूल का उपयोग करें।',
      },
      {
        key: 'shopping_offers',
        title: 'शॉपिंग और ऑफर्स',
        description:
          'सत्यापित पार्टनर ऑफर्स, क्यूरेटेड न्यूज़/वीडियो और शॉपिंग पार्टनर प्रीव्यू देखें।',
      },
      {
        key: 'daily_attendance',
        title: 'डेली अटेंडेंस',
        description:
          '7-दिन के चक्र में प्रतिदिन IST समय के अनुसार चेक-इन करें और एडमिन द्वारा निर्धारित प्रमोशनल पॉइंट्स वॉलेट हिस्ट्री में प्राप्त करें।',
      },
      {
        key: 'referral_network',
        title: '8-लेवल रेफरल नेटवर्क',
        description:
          'अधिकतम 8 सत्यापित स्तरों (लेवल 1 डायरेक्ट और लेवल 2-8 इनडायरेक्ट) तक अपनी टीम बनाएं। पात्रता और प्रमोशनल रिवॉर्ड एडमिन पॉलिसी द्वारा नियंत्रित होते हैं।',
      },
      {
        key: 'help_support',
        title: 'हेल्प और सपोर्ट',
        description:
          'ऐप के भीतर सपोर्ट टिकट बनाएं या कार्य समय के दौरान आधिकारिक WhatsApp और ईमेल पर सहायता प्राप्त करें।',
      },
    ],
  },
};

export interface IAppConfig extends Document {
  key: string;
  attendanceEnabled: boolean;
  attendanceRewards: number[];
  coinsPerRupee: number;
  minWithdrawalCoins: number;
  supportDetails: ISupportDetails;
  featureFlags: IFeatureFlags;
  aboutUs: IAboutUsContent;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const aboutUsSectionSchema = new Schema<IAboutUsSectionItem>(
  {
    key: { type: String, required: true, trim: true, maxlength: 60 },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, required: true, trim: true, maxlength: 600 },
  },
  { _id: false }
);

const aboutUsLocaleSchema = new Schema<IAboutUsLocaleContent>(
  {
    tagline: { type: String, required: true, trim: true, maxlength: 200 },
    overview: { type: String, required: true, trim: true, maxlength: 1000 },
    mission: { type: String, required: true, trim: true, maxlength: 1000 },
    payoutDisclosure: { type: String, required: true, trim: true, maxlength: 1000 },
    sections: { type: [aboutUsSectionSchema], default: [] },
  },
  { _id: false }
);

const appConfigSchema = new Schema<IAppConfig>(
  {
    key: { type: String, default: 'global', unique: true },
    attendanceEnabled: { type: Boolean, default: true },
    attendanceRewards: {
      type: [Number],
      default: [5, 10, 15, 20, 25, 30, 50],
      validate: {
        validator: (arr: number[]) =>
          Array.isArray(arr) &&
          arr.length === 7 &&
          arr.every((v) => Number.isInteger(v) && v >= 0 && v <= 100000),
        message: 'Attendance rewards must be an array of 7 integers between 0 and 100,000.',
      },
    },
    coinsPerRupee: {
      type: Number,
      default: 100,
      min: 1,
    },
    minWithdrawalCoins: {
      type: Number,
      default: 5000,
      min: 100,
    },
    supportDetails: {
      whatsappNumber: { type: String, default: '+91 9546252445', trim: true },
      email: { type: String, default: 'support@adpayon.com', trim: true },
      businessEmail: { type: String, default: 'business@adpayon.com', trim: true },
      timings: { type: String, default: '10:00 AM - 7:00 PM (सोमवार - शनिवार)', trim: true },
      officeAddress: { type: String, default: 'Adpayon Digital Private Limited, India', trim: true },
    },
    featureFlags: {
      socialMediaEnabled: { type: Boolean, default: true },
      businessPromotionEnabled: { type: Boolean, default: true },
      academyEnabled: { type: Boolean, default: true },
      marketingMaterialsEnabled: { type: Boolean, default: true },
      financialCatalogueEnabled: { type: Boolean, default: true },
      liveMeetingsDownlineHostEnabled: { type: Boolean, default: true },
      scanDirectEnabled: { type: Boolean, default: false },
    },
    aboutUs: {
      en: { type: aboutUsLocaleSchema, default: () => DEFAULT_ABOUT_US_CONTENT.en },
      hi: { type: aboutUsLocaleSchema, default: () => DEFAULT_ABOUT_US_CONTENT.hi },
    },
    version: { type: Number, default: 1 },
  },
  {
    timestamps: true,
    collection: 'app_configs',
  }
);

export const AppConfig = model<IAppConfig>('AppConfig', appConfigSchema);
