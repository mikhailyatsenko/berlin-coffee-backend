import { placesResolver } from "./allPlacesResolver/placesResolver.js";
import { filteredPlacesResolver } from "./filteredPlacesResolver/filteredPlacesResolver.js";
import { neighborhoodShortlistsResolver } from "./neighborhoodShortlistsResolver/neighborhoodShortlistsResolver.js";
import { collectionResolver } from "./collectionsResolver/collectionResolver.js";
import { collectionsResolver } from "./collectionsResolver/collectionsResolver.js";
import { nearbyPlacesResolver } from "./nearbyPlacesResolver/nearbyPlacesResolver.js";
import { favoritePlacesResolver } from "./favoritePlacesResolver/favoritePlacesResolver.js";
import { toggleFavoriteResolver } from "./toggleFavoriteResolver/toggleFavoriteResolver.js";
import { deleteReviewResolver } from "./deleteReviewResolver/deleteReviewResolver.js";
import { deleteReviewPhotoResolver } from "./deleteReviewPhotoResolver/deleteReviewPhotoResolver.js";
import { placeReviewsResolver } from "./placeReviewsResolver/placeReviewsResolver.js";
import { registerUserResolver } from "./registerUser/registerUserResolver.js";
import { signInWithEmailResolver } from "./signInWithEmailResolver/signInWithEmailResolver.js";
import { loginWithGoogleResolver } from "./loginWithGoogleResolver/loginWithGoogleResolver.js";
import { currentUserResolver } from "./currentUserResolver/currentUserResolver.js";
import { logoutResolver } from "./logoutReslover/logoutReslover.js";
import { refreshTokenResolver } from "./refreshTokenResolver/refreshTokenResolver.js";
import { userReviewActivityResolver } from "./userReviewActivityResolver/userReviewActivityResolver.js";
import { setNewPasswordResolver } from "./setNewPasswordResolver/setNewPasswordResolver.js";
import { updatePersonalDataResolver } from "./updatePersonalDataResolver/updatePersonalDataResolver.js";
import { uploadAvatarResolver } from "./uploadAvatarResolver/uploadAvatarResolver.js";
import { deleteAvatarResolver } from "./deleteAvatarResolver/deleteAvatarResolver.js";
import { deleteAccountResolver } from "./deleteAccountResolver/deleteAccountResolver.js";
import { toggleCharacteristicResolver } from "./toggleCharacteristicResolver/toggleCharacteristicResolver.js";
import { addTextReviewResolver } from "./addTextReviewResolver/addTextReviewResolver.js";
import { addRatingResolver } from "./addRatingResolver/addRatingResolver.js";
import { contactFormResolver } from "./contactFormResolver/contactFormResolver.js";
import { resendConfirmationEmailResolver } from "./registerUser/resendConfirmationEmailResolver.js";
import { confirmEmailResolver } from "./registerUser/confirmEmailResolver.js";
import { placeResolver } from "./placeResolver/placeResolver.js";
import GraphQLJSON from "graphql-type-json";
import type { Resolvers } from "../generated/types.js";
import { requestPasswordResetResolver } from "./passwordReset/requestPasswordResetResolver.js";
import { validatePasswordResetTokenResolver } from "./passwordReset/validatePasswordResetTokenResolver.js";
import { resetPasswordResolver } from "./passwordReset/resetPasswordResolver.js";
import { availableAdditionalInfoTagsResolver } from "./availableAdditionalInfoTagsResolver/availableAdditionalInfoTagsResolver.js";
import { featureGroupsResolver } from "./featureGroupsResolver/featureGroupsResolver.js";
import { availableNeighborhoodsResolver } from "./availableNeighborhoodsResolver/availableNeighborhoodsResolver.js";
import { reportInaccuracyResolver } from "./reportInaccuracyResolver/reportInaccuracyResolver.js";
import { createGuestIdentityResolver } from "./guestIdentityResolver/createGuestIdentityResolver.js";
import { claimGuestReviewsResolver } from "./guestIdentityResolver/claimGuestReviewsResolver.js";
import { uploadReviewImageResolver } from "./uploadReviewImageResolver/uploadReviewImageResolver.js";
import { submitPlaceSuggestionResolver } from "./placeSuggestionResolver/submitPlaceSuggestionResolver.js";
import { placeSuggestionForReviewResolver } from "./placeSuggestionResolver/placeSuggestionForReviewResolver.js";
import { publishPlaceSuggestionResolver } from "./placeSuggestionResolver/publishPlaceSuggestionResolver.js";
import { rejectPlaceSuggestionResolver } from "./placeSuggestionResolver/rejectPlaceSuggestionResolver.js";
import { uploadPlaceSuggestionPhotoResolver } from "./placeSuggestionResolver/uploadPlaceSuggestionPhotoResolver.js";
import { uploadPlaceSuggestionPhotoAsAdminResolver } from "./placeSuggestionResolver/uploadPlaceSuggestionPhotoAsAdminResolver.js";
import { deletePlaceSuggestionPhotoResolver } from "./placeSuggestionResolver/deletePlaceSuggestionPhotoResolver.js";
import { findGoogleIdsForSuggestionResolver } from "./placeSuggestionResolver/findGoogleIdsForSuggestionResolver.js";

export const resolvers: Resolvers = {
  JSON: GraphQLJSON,
  Query: {
    places: placesResolver,
    filteredPlaces: filteredPlacesResolver,
    featureGroups: featureGroupsResolver,
    neighborhoodShortlists: neighborhoodShortlistsResolver,
    collections: collectionsResolver,
    collection: collectionResolver,
    nearbyPlaces: nearbyPlacesResolver,
    favoritePlaces: favoritePlacesResolver,
    place: placeResolver,
    currentUser: currentUserResolver,
    placeReviews: placeReviewsResolver,
    userReviewActivity: userReviewActivityResolver,
    availableAdditionalInfoTags: availableAdditionalInfoTagsResolver,
    availableNeighborhoods: availableNeighborhoodsResolver,
    placeSuggestionForReview: placeSuggestionForReviewResolver,
    findGoogleIdsForSuggestion: findGoogleIdsForSuggestionResolver,
  },

  Mutation: {
    registerUser: registerUserResolver,
    loginWithGoogle: loginWithGoogleResolver,
    signInWithEmail: signInWithEmailResolver,
    logout: logoutResolver,
    refreshToken: refreshTokenResolver,
    resendConfirmationEmail: resendConfirmationEmailResolver,
    confirmEmail: confirmEmailResolver,
    requestPasswordReset: requestPasswordResetResolver,
    validatePasswordResetToken: validatePasswordResetTokenResolver,
    resetPassword: resetPasswordResolver,

    updatePersonalData: updatePersonalDataResolver,
    setNewPassword: setNewPasswordResolver,
    uploadAvatar: uploadAvatarResolver,
    deleteAvatar: deleteAvatarResolver,
    deleteAccount: deleteAccountResolver,

    createGuestIdentity: createGuestIdentityResolver,
    claimGuestReviews: claimGuestReviewsResolver,

    addRating: addRatingResolver,
    addTextReview: addTextReviewResolver,
    toggleFavorite: toggleFavoriteResolver,
    deleteReview: deleteReviewResolver,
    deleteReviewPhoto: deleteReviewPhotoResolver,
    toggleCharacteristic: toggleCharacteristicResolver,
    uploadReviewImage: uploadReviewImageResolver,
    submitPlaceSuggestion: submitPlaceSuggestionResolver,
    uploadPlaceSuggestionPhoto: uploadPlaceSuggestionPhotoResolver,
    uploadPlaceSuggestionPhotoAsAdmin: uploadPlaceSuggestionPhotoAsAdminResolver,
    deletePlaceSuggestionPhoto: deletePlaceSuggestionPhotoResolver,
    publishPlaceSuggestion: publishPlaceSuggestionResolver,
    rejectPlaceSuggestion: rejectPlaceSuggestionResolver,

    contactForm: contactFormResolver,
    reportInaccuracy: reportInaccuracyResolver,
  },
};
