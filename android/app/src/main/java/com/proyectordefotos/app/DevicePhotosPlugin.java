package com.proyectordefotos.app;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Log;

import androidx.annotation.NonNull;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

@CapacitorPlugin(
    name = "DevicePhotos",
    permissions = {
        @Permission(strings = { Manifest.permission.READ_MEDIA_IMAGES }, alias = DevicePhotosPlugin.PHOTOS_PERMISSION),
        @Permission(strings = { Manifest.permission.READ_MEDIA_VIDEO }, alias = DevicePhotosPlugin.VIDEOS_PERMISSION),
        @Permission(strings = { Manifest.permission.READ_EXTERNAL_STORAGE }, alias = DevicePhotosPlugin.LEGACY_PHOTOS_PERMISSION)
    }
)
public class DevicePhotosPlugin extends Plugin {
    static final String PHOTOS_PERMISSION = "photos";
    static final String VIDEOS_PERMISSION = "videos";
    static final String LEGACY_PHOTOS_PERMISSION = "legacyPhotos";
    private static final int DEFAULT_LIMIT = 0;
    private static final String TAG = "DevicePhotosPlugin";

    @PluginMethod
    public void requestPermissions(PluginCall call) {
        Log.d(TAG, "requestPermissions invoked");
        if (hasMediaPermissions()) {
            JSObject result = new JSObject();
            result.put(PHOTOS_PERMISSION, "granted");
            call.resolve(result);
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            requestPermissionForAliases(new String[] { PHOTOS_PERMISSION, VIDEOS_PERMISSION }, call, "permissionsCallback");
            return;
        }

        requestPermissionForAlias(getPhotoPermissionAlias(), call, "permissionsCallback");
    }

    @PermissionCallback
    private void permissionsCallback(PluginCall call) {
        Log.d(TAG, "permissionsCallback state=" + hasMediaPermissions());
        JSObject result = new JSObject();
        result.put(PHOTOS_PERMISSION, hasMediaPermissions() ? "granted" : "denied");

        if (!hasMediaPermissions()) {
            call.resolve(result);
            return;
        }

        call.resolve(result);
    }

    @PluginMethod
    public void loadPhotos(PluginCall call) {
        Log.d(TAG, "loadPhotos invoked");
        if (!hasMediaPermissions()) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                requestPermissionForAliases(new String[] { PHOTOS_PERMISSION, VIDEOS_PERMISSION }, call, "loadPhotosAfterPermissionCallback");
                return;
            }

            requestPermissionForAlias(getPhotoPermissionAlias(), call, "loadPhotosAfterPermissionCallback");
            return;
        }

        call.resolve(loadPhotosInternal(call.getInt("limit", DEFAULT_LIMIT)));
    }

    @PermissionCallback
    private void loadPhotosAfterPermissionCallback(PluginCall call) {
        Log.d(TAG, "loadPhotosAfterPermissionCallback state=" + hasMediaPermissions());
        if (!hasMediaPermissions()) {
            call.reject("Photos permission denied");
            return;
        }

        call.resolve(loadPhotosInternal(call.getInt("limit", DEFAULT_LIMIT)));
    }

    private boolean hasMediaPermissions() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return getPermissionState(PHOTOS_PERMISSION) == PermissionState.GRANTED
                && getPermissionState(VIDEOS_PERMISSION) == PermissionState.GRANTED;
        }

        return getPermissionState(getPhotoPermissionAlias()) == PermissionState.GRANTED;
    }

    @NonNull
    private String getPhotoPermissionAlias() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return PHOTOS_PERMISSION;
        }

        return LEGACY_PHOTOS_PERMISSION;
    }

    @NonNull
    private JSObject loadPhotosInternal(int requestedLimit) {
        int limit = requestedLimit > 0 ? requestedLimit : Integer.MAX_VALUE;
        Log.d(TAG, "loadPhotosInternal limit=" + limit + " sdk=" + Build.VERSION.SDK_INT);
        ContentResolver resolver = getContext().getContentResolver();
        List<MediaEntry> mediaEntries = new ArrayList<>();
        mediaEntries.addAll(queryMediaEntries(
            resolver,
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            MediaStore.Images.Media._ID,
            MediaStore.Images.Media.DISPLAY_NAME,
            MediaStore.Images.Media.DATE_TAKEN,
            MediaStore.Images.Media.DATE_ADDED,
            "image"
        ));
        mediaEntries.addAll(queryMediaEntries(
            resolver,
            MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
            MediaStore.Video.Media._ID,
            MediaStore.Video.Media.DISPLAY_NAME,
            MediaStore.Video.Media.DATE_TAKEN,
            MediaStore.Video.Media.DATE_ADDED,
            "video"
        ));

        Collections.sort(mediaEntries, Comparator.comparingLong(MediaEntry::getTimestamp).reversed());

        JSArray photos = new JSArray();
        int count = 0;
        for (MediaEntry entry : mediaEntries) {
            if (count >= limit) {
                break;
            }

            String localPath = cacheMediaLocally(resolver, entry.uri, entry.id, entry.displayName);
            if (localPath == null) {
                Log.w(TAG, "Skipping media because local cache copy failed for id=" + entry.id);
                continue;
            }

            JSObject photo = new JSObject();
            photo.put("id", String.valueOf(entry.id));
            photo.put("url", localPath);
            photo.put("source", entry.displayName);
            photo.put("timestamp", entry.timestamp);
            photo.put("mediaType", entry.mediaType);
            photos.put(photo);
            count++;
        }

        Log.d(TAG, "Loaded photos count=" + count);

        JSObject result = new JSObject();
        result.put("photos", photos);
        return result;
    }

    private List<MediaEntry> queryMediaEntries(
        ContentResolver resolver,
        Uri collection,
        String idColumnName,
        String displayNameColumnName,
        String dateTakenColumnName,
        String dateAddedColumnName,
        String mediaType
    ) {
        List<MediaEntry> entries = new ArrayList<>();
        String[] projection = new String[] {
            idColumnName,
            displayNameColumnName,
            dateTakenColumnName,
            dateAddedColumnName
        };
        String sortOrder = dateTakenColumnName + " DESC, " + dateAddedColumnName + " DESC";
        Cursor cursor;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Bundle queryArgs = new Bundle();
            queryArgs.putString(ContentResolver.QUERY_ARG_SQL_SORT_ORDER, sortOrder);
            cursor = resolver.query(collection, projection, queryArgs, null);
        } else {
            cursor = resolver.query(collection, projection, null, null, sortOrder);
        }

        if (cursor == null) {
            Log.w(TAG, "MediaStore query returned null cursor for type=" + mediaType);
            return entries;
        }

        try (Cursor ignored = cursor) {
            int idColumn = cursor.getColumnIndexOrThrow(idColumnName);
            int nameColumn = cursor.getColumnIndexOrThrow(displayNameColumnName);
            int dateTakenColumn = cursor.getColumnIndexOrThrow(dateTakenColumnName);
            int dateAddedColumn = cursor.getColumnIndexOrThrow(dateAddedColumnName);

            while (cursor.moveToNext()) {
                long id = cursor.getLong(idColumn);
                String displayName = cursor.getString(nameColumn);
                long dateTaken = cursor.getLong(dateTakenColumn);
                long dateAdded = cursor.getLong(dateAddedColumn);
                long timestamp = dateTaken > 0 ? dateTaken : dateAdded * 1000L;
                entries.add(new MediaEntry(
                    id,
                    displayName,
                    timestamp,
                    mediaType,
                    ContentUris.withAppendedId(collection, id)
                ));
            }
        }

        Log.d(TAG, "Queried media type=" + mediaType + " count=" + entries.size());
        return entries;
    }

    private String cacheMediaLocally(ContentResolver resolver, Uri contentUri, long id, String displayName) {
        File cacheDirectory = new File(getContext().getCacheDir(), "devicephotos");

        if (!cacheDirectory.exists() && !cacheDirectory.mkdirs()) {
            Log.e(TAG, "Could not create cache directory for device photos");
            return null;
        }

        String extension = ".jpg";
        if (displayName != null) {
            int dotIndex = displayName.lastIndexOf('.');
            if (dotIndex >= 0) {
              extension = displayName.substring(dotIndex);
            }
        }

        File destination = new File(cacheDirectory, "photo-" + id + extension);

        if (destination.exists() && destination.length() > 0) {
            return "https://localhost/_capacitor_file_" + destination.getAbsolutePath();
        }

        try (InputStream inputStream = resolver.openInputStream(contentUri);
             OutputStream outputStream = new FileOutputStream(destination)) {
            if (inputStream == null) {
                Log.e(TAG, "openInputStream returned null for uri=" + contentUri);
                return null;
            }

            byte[] buffer = new byte[8192];
            int bytesRead;
            while ((bytesRead = inputStream.read(buffer)) != -1) {
                outputStream.write(buffer, 0, bytesRead);
            }
            outputStream.flush();
            return "https://localhost/_capacitor_file_" + destination.getAbsolutePath();
        } catch (IOException exception) {
            Log.e(TAG, "Failed to copy image to local cache for uri=" + contentUri, exception);
            return null;
        }
    }

    private static final class MediaEntry {
        private final long id;
        private final String displayName;
        private final long timestamp;
        private final String mediaType;
        private final Uri uri;

        private MediaEntry(long id, String displayName, long timestamp, String mediaType, Uri uri) {
            this.id = id;
            this.displayName = displayName;
            this.timestamp = timestamp;
            this.mediaType = mediaType;
            this.uri = uri;
        }

        private long getTimestamp() {
            return timestamp;
        }
    }
}