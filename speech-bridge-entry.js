
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { registerPlugin } from '@capacitor/core';

const HeyAbc = registerPlugin('HeyAbc');

window.ABCSpeechRecognition = SpeechRecognition;
window.ABCHeyAbc = HeyAbc;

// استقبال إشارة الاستيقاظ من خدمة أندرويد.
HeyAbc.addListener('wakeWordDetected', () => {
    window.dispatchEvent(
        new CustomEvent('abc-hey-wake', {
            detail: { keyword: 'HEY ABC' }
        })
    );
});

// بدء خدمة الاستماع.
window.startHeyABC = async function () {
    try {
        const result = await HeyAbc.start();
        console.log('Hey ABC started:', result);
        return result;
    } catch (error) {
        console.error('Hey ABC start error:', error);
        return null;
    }
};

// إيقاف خدمة الاستماع.
window.stopHeyABC = async function () {
    try {
        return await HeyAbc.stop();
    } catch (error) {
        console.error('Hey ABC stop error:', error);
        return null;
    }
};
