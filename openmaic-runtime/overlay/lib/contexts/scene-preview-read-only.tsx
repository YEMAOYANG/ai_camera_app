'use client';

import { createContext, useContext } from 'react';

/** Private render inspection only. Never supplies a student attempt or dialogue. */
export const ScenePreviewReadOnlyContext = createContext(false);
export const useScenePreviewReadOnly = () => useContext(ScenePreviewReadOnlyContext);
