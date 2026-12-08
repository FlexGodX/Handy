//! A Core Audio global process tap (macOS 14.2+) wrapped in a private
//! aggregate device. It hears what every app plays, whatever the output
//! device: speakers, AirPods, a USB headset. cpal's own loopback taps one
//! output device and, for a device that also has a microphone (any headset),
//! opens that microphone instead, so meetings build this one. The aggregate
//! is visible to this process only and shows up in cpal's input device list
//! under `name`. Adapted from cpal 0.18's `coreaudio/macos/loopback.rs`.

use std::ffi::{c_void, CStr};
use std::mem::MaybeUninit;
use std::ptr::NonNull;

use anyhow::{anyhow, Result};
use objc2::AnyThread;
use objc2_core_audio::{
    kAudioAggregateDeviceNameKey, kAudioAggregateDeviceTapAutoStartKey,
    kAudioAggregateDeviceTapListKey, kAudioAggregateDeviceUIDKey, kAudioEndPointDeviceIsPrivateKey,
    kAudioSubTapDriftCompensationKey, kAudioSubTapUIDKey, AudioHardwareCreateAggregateDevice,
    AudioHardwareCreateProcessTap, AudioHardwareDestroyAggregateDevice,
    AudioHardwareDestroyProcessTap, AudioObjectID, CATapDescription, CATapMuteBehavior,
};
use objc2_core_foundation::{
    kCFAllocatorDefault, kCFTypeArrayCallBacks, kCFTypeDictionaryKeyCallBacks,
    kCFTypeDictionaryValueCallBacks, CFArray, CFDictionary, CFMutableDictionary, CFRetained,
    CFString,
};
use objc2_foundation::{NSArray, NSNumber, NSString};

pub struct SystemTap {
    tap_id: AudioObjectID,
    aggregate_id: AudioObjectID,
    /// The aggregate's name, as cpal reports it in `description().name()`.
    pub name: String,
}

impl SystemTap {
    pub fn new() -> Result<Self> {
        let stamp = format!(
            "{}.{}",
            std::process::id(),
            chrono::Utc::now().timestamp_millis()
        );
        let name = format!("Handy Pro system audio {stamp}");

        let tap_desc = unsafe {
            CATapDescription::initStereoGlobalTapButExcludeProcesses(
                CATapDescription::alloc(),
                &NSArray::new(),
            )
        };
        unsafe {
            tap_desc.setMuteBehavior(CATapMuteBehavior::Unmuted); // still heard on the speakers
            tap_desc.setName(&NSString::from_str(&name));
            tap_desc.setPrivate(true);
        }
        let mut tap_id = MaybeUninit::<AudioObjectID>::uninit();
        let status =
            unsafe { AudioHardwareCreateProcessTap(Some(tap_desc.as_ref()), tap_id.as_mut_ptr()) };
        if status != 0 {
            return Err(anyhow!(
                "Could not create the system audio tap (OSStatus {status}); macOS 14.2+ and the \
                 audio capture permission are needed"
            ));
        }
        let tap_id = unsafe { tap_id.assume_init() };
        let tap_uid = unsafe { tap_desc.UUID().UUIDString() };

        let props = aggregate_properties(&tap_uid, &format!("com.handyplus.tap.{stamp}"), &name);
        let mut aggregate_id: AudioObjectID = 0;
        let status = unsafe {
            AudioHardwareCreateAggregateDevice(props.as_ref(), NonNull::from(&mut aggregate_id))
        };
        if status != 0 {
            unsafe { AudioHardwareDestroyProcessTap(tap_id) };
            return Err(anyhow!(
                "Could not create the system audio device (OSStatus {status})"
            ));
        }
        Ok(Self {
            tap_id,
            aggregate_id,
            name,
        })
    }
}

impl Drop for SystemTap {
    fn drop(&mut self) {
        unsafe {
            AudioHardwareDestroyAggregateDevice(self.aggregate_id);
            AudioHardwareDestroyProcessTap(self.tap_id);
        }
    }
}

fn cfstr(key: &'static CStr) -> CFRetained<CFString> {
    unsafe {
        CFString::with_c_string(
            kCFAllocatorDefault,
            key.as_ptr(),
            0x08000100, /* UTF-8 */
        )
    }
    .expect("static Core Audio key is valid UTF-8")
}

/// `{ name, uid, taps: [{ uid: tap, drift: YES }], tapAutoStart: YES, private: YES }`
fn aggregate_properties(tap_uid: &NSString, uid: &str, name: &str) -> CFRetained<CFDictionary> {
    let yes = NSNumber::initWithBool(NSNumber::alloc(), true);
    unsafe {
        let new_dict = |cap| {
            CFMutableDictionary::new(
                kCFAllocatorDefault,
                cap,
                &kCFTypeDictionaryKeyCallBacks,
                &kCFTypeDictionaryValueCallBacks,
            )
            .expect("CFDictionary allocation")
        };
        let set = |dict: &CFMutableDictionary, key: &'static CStr, value: *const c_void| {
            CFMutableDictionary::set_value(
                Some(dict),
                &*cfstr(key) as *const _ as *const c_void,
                value,
            );
        };

        let tap = new_dict(2);
        set(
            &tap,
            kAudioSubTapUIDKey,
            tap_uid as *const _ as *const c_void,
        );
        set(
            &tap,
            kAudioSubTapDriftCompensationKey,
            &*yes as *const _ as *const c_void,
        );
        let taps_list = [tap];
        let taps = CFArray::new(
            kCFAllocatorDefault,
            taps_list.as_ptr() as *mut *const c_void,
            taps_list.len() as _,
            &kCFTypeArrayCallBacks,
        )
        .expect("CFArray allocation");

        let dict = new_dict(5);
        let name = CFString::from_str(name);
        let uid = CFString::from_str(uid);
        set(
            &dict,
            kAudioAggregateDeviceNameKey,
            &*name as *const _ as *const c_void,
        );
        set(
            &dict,
            kAudioAggregateDeviceUIDKey,
            &*uid as *const _ as *const c_void,
        );
        set(
            &dict,
            kAudioAggregateDeviceTapListKey,
            &*taps as *const _ as *const c_void,
        );
        set(
            &dict,
            kAudioAggregateDeviceTapAutoStartKey,
            &*yes as *const _ as *const c_void,
        );
        set(
            &dict,
            kAudioEndPointDeviceIsPrivateKey,
            &*yes as *const _ as *const c_void,
        );
        CFRetained::cast_unchecked::<CFDictionary>(dict)
    }
}
